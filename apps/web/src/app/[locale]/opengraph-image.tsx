import { ImageResponse } from 'next/og'

export const alt = 'Avela — Speak English with confidence'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        alignItems: 'center',
        background: '#f7f5ef',
        color: '#1c2c26',
        display: 'flex',
        height: '100%',
        justifyContent: 'center',
        padding: 64,
        position: 'relative',
        width: '100%',
      }}
    >
      <div
        style={{
          background: '#cde66f',
          borderRadius: 999,
          height: 360,
          opacity: 0.7,
          position: 'absolute',
          right: -80,
          top: -110,
          width: 360,
        }}
      />
      <div style={{ display: 'flex', flexDirection: 'column', maxWidth: 980 }}>
        <div
          style={{ alignItems: 'center', display: 'flex', fontSize: 34, fontWeight: 700, gap: 16 }}
        >
          <div
            style={{
              alignItems: 'center',
              background: '#1c2c26',
              borderRadius: 20,
              color: 'white',
              display: 'flex',
              height: 64,
              justifyContent: 'center',
              width: 64,
            }}
          >
            A
          </div>
          Avela
        </div>
        <div
          style={{
            fontSize: 80,
            fontWeight: 700,
            letterSpacing: -4,
            lineHeight: 1.02,
            marginTop: 48,
          }}
        >
          Speak the English you already know.
        </div>
        <div style={{ color: '#5d6a65', fontSize: 28, marginTop: 30 }}>
          Real conversations. Clear feedback. Confident speaking.
        </div>
      </div>
    </div>,
    size,
  )
}
