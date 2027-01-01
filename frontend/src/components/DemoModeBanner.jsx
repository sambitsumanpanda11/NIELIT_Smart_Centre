import { useEffect, useState } from 'react';
import { apiFetch } from '../utils/apiClient';

export default function DemoModeBanner() {
  const [isDemo, setIsDemo] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch('/app-mode')
      .then(async (res) => {
        if (!active || !res.ok) return;
        const data = await res.json();
        if (active) setIsDemo(Boolean(data?.demo_mode));
      })
      .catch(() => {
        // Ignore if backend temporarily unreachable
      });
    return () => { active = false; };
  }, []);

  if (!isDemo) return null;

  return (
    <div
      role="status"
      data-demo-banner="true"
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 10000,
        width: '100%',
        background: '#b45309',
        color: '#ffffff',
        textAlign: 'center',
        padding: '6px 12px',
        fontSize: '0.8rem',
        fontWeight: 700,
        letterSpacing: '0.06em',
        boxShadow: '0 2px 6px rgba(0,0,0,0.18)',
      }}
    >
      DEMO DATA — Connected to isolated demo database (nielit_smart_centre_demo). Email &amp; MQTT disabled.
    </div>
  );
}
