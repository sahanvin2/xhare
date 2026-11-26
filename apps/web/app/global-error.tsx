'use client';

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Root error boundary for the production 500 page. Replaces the root layout
 * when an uncaught error occurs, so it renders its own `<html>` and `<body>`.
 */
export default function GlobalError({ reset }: GlobalErrorProps) {
  return (
    <html lang="en">
      <body>
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#000000',
            color: '#ffffff',
            fontFamily: 'system-ui, sans-serif',
            textAlign: 'center',
            padding: '24px',
          }}
        >
          <div style={{ fontSize: '72px', fontWeight: 900, color: '#FF3B30' }}>500</div>
          <h1 style={{ fontSize: '24px', marginTop: '16px' }}>Something went wrong</h1>
          <p style={{ maxWidth: 360, color: 'rgba(255,255,255,0.6)', fontSize: 14 }}>
            An unexpected error occurred. Please try again in a moment.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: '24px',
              height: '40px',
              padding: '0 16px',
              borderRadius: '6px',
              background: '#FE2C55',
              color: '#fff',
              fontWeight: 600,
              fontSize: 14,
              border: 'none',
              cursor: 'pointer',
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}