// ═══════════════════════════════════════════════════════════════════
// FÍSICA CLÁSSICA — Acústica e Ondulatória
//
// Som é onda LONGITUDINAL: o ar não sobe e desce, ele comprime e rarefaz
// na direção da propagação. A faixa principal mostra isso — moléculas
// oscilando em torno da posição de repouso:
//
//   s(x,t) = s₀·sen(kx − ωt),   k = 2π/λ,   λ = v/f
//   p(x,t) ∝ −∂s/∂x = −cos(kx − ωt)      (¼ de ciclo defasada de s)
//
// AS ESCALAS SÃO FIXAS, e isso é o principal desta simulação. A janela
// de ar (em metros), a base de tempo do osciloscópio (em ms) e a câmera
// lenta NÃO dependem da frequência. Por isso, ao dobrar f:
//   · cabem o dobro de ondas na faixa e no osciloscópio;
//   · as moléculas oscilam duas vezes mais rápido;
//   · mas as cristas andam na MESMA velocidade: v só depende do ar.
// (Ajustar a janela a λ faria toda frequência parecer idêntica.)
//
// De 20 Hz a 20 kHz, λ vai de 17 m a 1,7 cm: nenhuma janela mostra tudo.
// Quem troca a janela é a pessoa, nunca a simulação — senão um som mais
// agudo poderia aparecer com ondas mais largas.
//
//  · dB é logarítmico:  p = p₀·10^(dB/20)
//  · v cresce com a temperatura:  v = 331,3·√(1 + T/273,15). Com f fixa,
//    ar quente estica λ na faixa, mas não muda o período no osciloscópio.
//  · Para a mesma pressão, o deslocamento s₀ é proporcional a λ.
// ═══════════════════════════════════════════════════════════════════
import { useCallback } from 'react'
import {
  SimCanvas, C, Q, ACCENT, clear, text, caption, readout,
  plot, hexA, clamp, rng, sci,
} from '../engine'

const A     = ACCENT['fisica-classica']
const P_REF = 20e-6    // Pa — limiar da audição humana (0 dB SPL)

// Janelas: metros de ar, base de tempo (ms) e câmera lenta. As três
// grandezas andam juntas: a 20 °C, as duas vistas mostram quase o mesmo
// número de ondas, e uma crista cruza a faixa em ~5,8 s em qualquer uma.
const WINDOWS = [
  { m: 10,  ms: 30,  slow: 200,   label: '10 m' },
  { m: 2,   ms: 6,   slow: 1000,  label: '2 m' },
  { m: 0.2, ms: 0.6, slow: 10000, label: '20 cm' },
]
const windowOf = p => WINDOWS[p.janela ?? 1] ?? WINDOWS[1]

const MIN_LAM_PX = 10       // abaixo disto as ondas se fundem na tela
const N_MOL = 1500
const MIC = 0.75            // posição do microfone (fração da janela)

// Tons prontos: 1500 moléculas por quadro não devem montar 1500 strings.
const SHADES = Array.from({ length: 12 }, (_, i) => hexA(A, 0.1 + (0.9 * i) / 11))

/** Velocidade do som no ar seco em função da temperatura (°C). */
const vSound = (tempC) => 331.3 * Math.sqrt(1 + tempC / 273.15)

const num = (v, d) => v.toFixed(d).replace('.', ',')
const fmtLen = m => (m >= 1 ? `${num(m, 2)} m` : `${num(m * 100, 1)} cm`)

const NOTES = ['Dó', 'Dó#', 'Ré', 'Ré#', 'Mi', 'Fá', 'Fá#', 'Sol', 'Sol#', 'Lá', 'Lá#', 'Si']
/** Nota musical mais próxima, a partir de Lá4 = 440 Hz. */
function noteName(f) {
  const n = Math.round(12 * Math.log2(f / 440))
  const idx = ((n + 9) % 12 + 12) % 12
  const oct = 4 + Math.floor((n + 9) / 12)
  const cents = Math.round(1200 * Math.log2(f / (440 * 2 ** (n / 12))))
  return `${NOTES[idx]}${oct} ${cents >= 0 ? '+' : ''}${cents}¢`
}

export default function OndasSomCanvas({ params, running, resetKey }) {
  const setup = useCallback(() => {
    const rand = rng(7)
    return {
      phase: 0,        // ciclos (acumulada: mudar f não dá salto na onda)
      // Posições de repouso fixas, um pouco além das bordas da faixa.
      mol: Array.from({ length: N_MOL }, () => ({ u: -0.15 + 1.3 * rand(), row: rand() })),
    }
  }, [])

  const step = useCallback((s, dt, p) => {
    // Câmera lenta fixa: o ritmo na tela é proporcional a f.
    s.phase = (s.phase + ((p.frequency ?? 440) / windowOf(p).slow) * dt) % 1
  }, [])

  const render = useCallback((ctx, s, p, view) => {
    const { w, h } = view
    clear(ctx, view)

    const f  = p.frequency ?? 440
    const dB = p.amplitude ?? 60
    const tempC = p.temperature ?? 20
    const win = windowOf(p)
    const v = vSound(tempC)
    const lambda = v / f              // m
    const T = 1 / f                   // s
    const pPa = P_REF * 10 ** (dB / 20)
    const amp = clamp((dB - 10) / 90, 0, 1)   // ~como o ouvido percebe o volume

    const compact = w < 700
    const stageW = compact ? w : w * 0.60
    const fx = 48, fw = stageW - fx - 18       // à esquerda fica o alto-falante
    const fy = 62, fh = clamp(h * 0.27, 70, 150)
    const pxm = fw / win.m                     // px por metro: NÃO depende de f
    const lamPx = lambda * pxm
    const waves = win.m / lambda
    const merged = lamPx < MIN_LAM_PX
    const TAU = 2 * Math.PI
    const argAt = xPx => TAU * (xPx / lamPx - s.phase)

    // ── Estado ────────────────────────────────────────────────────
    const fits = o => o.m / lambda >= 0.5 && lambda * (fw / o.m) >= MIN_LAM_PX
    const better = fits(win) ? null : [WINDOWS[1], WINDOWS[0], WINDOWS[2]].find(fits)
    const hintY = caption(ctx,
      merged ? `Mais de ${Math.floor(waves)} ondas em ${win.label} de ar`
             : `${waves < 1 ? 'Cabe' : 'Cabem'} ${num(waves, waves < 10 ? 1 : 0)} ${waves < 2 ? 'onda' : 'ondas'} em ${win.label} de ar`,
      16, 22, A, stageW - 28)
    if (better) {
      caption(ctx, `${merged ? 'Juntas demais para ver' : 'Larga demais para ver'}: use a janela de ${better.label}`,
        16, hintY + 2, Q.warn, stageW - 28)
    }

    // ── Faixa de ar ───────────────────────────────────────────────
    ctx.save()
    ctx.beginPath(); ctx.rect(fx, fy, fw, fh); ctx.clip()
    // s₀ ∝ λ mantém o contraste; o teto evita que, com λ enorme, o ar
    // inteiro saia da faixa.
    const disp = amp * Math.min(lamPx * 0.085, fw * 0.10)
    for (const m of s.mol) {
      const x0 = m.u * fw
      const arg = argAt(x0)
      const d = merged ? 0 : disp * Math.sin(arg)
      const press = merged ? 0 : -Math.cos(arg)          // +1 compressão, −1 rarefação
      const shade = clamp(Math.round((0.34 + 0.66 * amp * press) * 11), 0, 11)
      ctx.fillStyle = SHADES[shade]
      ctx.fillRect(fx + x0 + d - 1.2, fy + 4 + m.row * (fh - 10), 2.4, 2.4)
    }

    // uma molécula marcada: ela vai e volta, não viaja com a onda
    if (!merged) {
      const x0 = fw * 0.3, my = fy + fh * 0.5
      ctx.strokeStyle = hexA(C.ink, 0.7)
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(fx + x0 - disp, my + 10); ctx.lineTo(fx + x0 + disp, my + 10)
      ctx.stroke()
      ctx.fillStyle = C.ink
      ctx.beginPath(); ctx.arc(fx + x0 + disp * Math.sin(argAt(x0)), my, 4.5, 0, TAU); ctx.fill()
    }

    // microfone: é aqui que o osciloscópio mede
    const micPx = fw * MIC
    ctx.strokeStyle = Q.velocity
    ctx.lineWidth = 1.8
    ctx.setLineDash([5, 4])
    ctx.beginPath(); ctx.moveTo(fx + micPx, fy); ctx.lineTo(fx + micPx, fy + fh); ctx.stroke()
    ctx.setLineDash([])
    ctx.restore()

    ctx.strokeStyle = C.line
    ctx.lineWidth = 1
    ctx.strokeRect(fx + 0.5, fy + 0.5, fw, fh)

    // alto-falante: o cone empurra o ar no ritmo de f
    const cone = amp * 6 * Math.sin(-TAU * s.phase)
    const cy = fy + fh / 2
    const ch = Math.min(fh * 0.36, 38)
    ctx.fillStyle = hexA(C.ink, 0.35)
    ctx.fillRect(12, cy - 11, 9, 22)
    ctx.fillStyle = C.ink
    ctx.beginPath()
    ctx.moveTo(21, cy - 9)
    ctx.lineTo(35 + cone, cy - ch); ctx.lineTo(35 + cone, cy + ch)
    ctx.lineTo(21, cy + 9)
    ctx.closePath(); ctx.fill()

    // ── Régua fixa, em metros ou centímetros ──────────────────────
    const cm = win.m < 1
    for (let i = 0; i <= 4; i++) {
      const x = fx + (i / 4) * fw
      const val = Number(((i / 4) * win.m * (cm ? 100 : 1)).toFixed(2))
      ctx.fillStyle = C.muted
      ctx.fillRect(x, fy + fh, 1, 5)
      text(ctx, `${String(val).replace('.', ',')}${i === 4 ? (cm ? ' cm' : ' m') : ''}`, x, fy + fh + 17,
        { size: 9, color: C.muted, align: i === 4 ? 'right' : 'center' })
    }

    // ── Um comprimento de onda, medido na mesma régua ─────────────
    const ly = fy + fh + 29
    const whole = lamPx <= fw
    const lx = fx + Math.min(lamPx, fw)
    ctx.strokeStyle = Q.kinetic
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(fx, ly); ctx.lineTo(lx, ly)
    ctx.moveTo(fx + 0.5, ly - 4); ctx.lineTo(fx + 0.5, ly + 4)
    if (whole) { ctx.moveTo(lx, ly - 4); ctx.lineTo(lx, ly + 4) }
    ctx.stroke()
    text(ctx, `λ = ${fmtLen(lambda)}${whole ? '' : ', maior que a janela'}`, fx, ly + 17,
      { size: 10, weight: 700, color: Q.kinetic })

    // ── Osciloscópio: pressão no microfone, base de tempo fixa ────
    const oy = fy + fh + 78
    const oh = Math.max(40, h - oy - 34)
    const ox = fx, ow = fw
    const cycles = f * win.ms / 1000
    const blur = ow / cycles < 5               // menos de 5 px por ciclo
    const micArg = argAt(micPx)
    const pressAt = ms => -amp * Math.cos(micArg - TAU * f * ms / 1000)
    const trace = []
    if (!blur) {
      const n = Math.ceil(ow * 1.5)
      for (let i = 0; i <= n; i++) {
        const ms = -win.ms + (i / n) * win.ms
        trace.push([ms, pressAt(ms)])
      }
    }
    const digits = win.ms < 1 ? 1 : 0
    caption(ctx, 'Pressão na linha tracejada, ao longo do tempo', ox, oy - 10, A, ow)
    const { sy: scopeY } = plot(ctx, { x: ox, y: oy, w: ow, h: oh }, {
      xDomain: [-win.ms, 0], yDomain: [-1.1, 1.1],
      xTicks: 3, yTicks: 2,
      fmtX: t => (Math.abs(t) < 1e-9 ? 'agora' : `${num(t, digits).replace('-', '−')} ms`),
      fmtY: y => (y > 0.5 ? '+' : y < -0.5 ? '−' : '0'),
      rules: [{ y: 0, color: C.faint, dash: [] }],
      series: [{ points: trace, color: A, width: 2 }],
      markers: blur ? [] : [{ x: 0, y: pressAt(0), color: Q.velocity, r: 4 }],
    })
    if (blur) {
      // oscila rápido demais para esta base de tempo: vira uma faixa
      ctx.fillStyle = hexA(A, 0.55)
      ctx.fillRect(ox, scopeY(amp), ow, scopeY(-amp) - scopeY(amp))
    }

    // ── Leituras ──────────────────────────────────────────────────
    const audible = f >= 20 && f <= 20000
    readout(ctx, w - 14, 14, [
      { k: 'f  frequência',  v: f >= 1000 ? `${(f / 1000).toFixed(2)} kHz` : `${f} Hz`, c: A },
      { k: 'λ  compr. onda', v: lambda >= 1 ? `${lambda.toFixed(2)} m` : `${(lambda * 100).toFixed(1)} cm`, c: Q.kinetic },
      { k: 'T  período',     v: T * 1000 >= 1 ? `${(T * 1000).toFixed(2)} ms` : `${(T * 1e6).toFixed(0)} µs` },
      { k: `v  no ar a ${tempC} °C`, v: `${v.toFixed(1)} m/s`, c: Q.field },
      { k: 'ondas na janela', v: waves.toFixed(1) },
      { k: 'nível sonoro',   v: `${dB} dB` },
      { k: 'p  pressão',     v: `${sci(pPa, 2)} Pa`, c: Q.thermal },
      { k: 'nota',           v: audible ? noteName(f) : '—' },
    ], { title: `v = λ · f (câmera lenta de ${win.slow}×)`, anchor: 'right', accent: A, minWidth: 200 })

    if (compact) return

    // ── λ contra f: em escala log, v = λ·f é uma reta ─────────────
    const gx = stageW + 52
    const gw = w - gx - 22
    const gh = h * 0.42
    const f0 = Math.log10(20), f1 = Math.log10(20000)
    const pow = e => 10 ** e
    caption(ctx, 'Mais frequência, onda mais curta', gx, 26, A)
    plot(ctx, { x: gx, y: 38, w: gw, h: gh }, {
      xDomain: [f0, f1], yDomain: [-2, 1.5],
      xTicks: 3, yTicks: 1, tickLabels: false,
      fmtX: e => `${pow(e).toFixed(0)} Hz`, fmtY: e => fmtLen(pow(e)),
      series: [{ points: [[f0, Math.log10(v / 20)], [f1, Math.log10(v / 20000)]], color: A, width: 2 }],
      markers: [{ x: Math.log10(f), y: Math.log10(lambda), color: Q.kinetic, r: 5 }],
    })
    ;['20', '200', '2 mil', '20 mil'].forEach((l, i) => {
      text(ctx, l, gx + (i / 3) * gw, 38 + gh + 14, { size: 9, color: C.muted, align: i === 3 ? 'right' : 'center' })
    })
    for (const [m, l] of [[10, '10 m'], [1, '1 m'], [0.1, '10 cm'], [0.01, '1 cm']]) {
      text(ctx, l, gx - 6, 38 + gh - ((Math.log10(m) + 2) / 3.5) * gh + 3, { size: 9, color: C.muted, align: 'right' })
    }
    text(ctx, 'frequência (Hz)', gx + gw, 38 + gh + 29, { size: 9, color: C.dim, align: 'right' })

    // ── λ comparado a coisas do dia a dia ─────────────────────────
    // Ondas bem maiores que um obstáculo o contornam; bem menores, não.
    const ry = 38 + gh + 62
    const things = [['ônibus', 12], ['porta', 0.8], ['mão', 0.18], ['moeda', 0.025]]
    const rowH = Math.min(26, (h - ry - 14) / (things.length + 1))
    if (rowH < 16) return
    const labelW = 62
    const lo = -2.2, span = 3.6                // 10^−2,2 m … 10^1,4 m
    const bar = m => clamp((Math.log10(m) - lo) / span, 0.01, 1) * (gw - labelW)
    caption(ctx, 'Tamanho da onda (escala log)', gx, ry - 6, A)
    ;[['onda', lambda], ...things].forEach(([name, m], i) => {
      const y = ry + 4 + i * rowH
      const on = i === 0
      text(ctx, name, gx, y + 11, { size: 10, weight: on ? 700 : 500, color: on ? Q.kinetic : C.dim })
      ctx.fillStyle = on ? Q.kinetic : C.faint
      ctx.fillRect(gx + labelW, y + 2, bar(m), 10)
    })
    const ex = gx + labelW + bar(lambda)
    ctx.strokeStyle = hexA(Q.kinetic, 0.6)
    ctx.setLineDash([3, 3])
    ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(ex, ry + 6); ctx.lineTo(ex, ry + 4 + (things.length + 1) * rowH); ctx.stroke()
    ctx.setLineDash([])
  }, [])

  return (
    <SimCanvas
      setup={setup} step={step} render={render}
      params={params} running={running} resetKey={resetKey}
    />
  )
}
