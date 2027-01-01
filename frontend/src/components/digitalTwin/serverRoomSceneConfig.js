/**
 * Single config-driven geometry specification for Server Room (SRV-G00).
 *
 * Uses 4 server racks (RACK-A..RACK-D) and real DB equipment mapped by
 * rack_code / u_start / u_height. Architectural dimensions default to
 * 10.0 m × 8.0 m × 3.2 m and are marked `assumed: true`.
 */
export function buildServerRoomSceneConfig() {
  return {
    assumed: true,
    width: 10.0,
    depth: 8.0,
    height: 3.2,
    racks: [
      { code: 'RACK-A', x: -2.4, z: -0.9, label: 'Rack A · Core Servers' },
      { code: 'RACK-B', x: -0.8, z: -0.9, label: 'Rack B · App & Storage' },
      { code: 'RACK-C', x: 0.8, z: -0.9, label: 'Rack C · Network & Firewall' },
      { code: 'RACK-D', x: 2.4, z: -0.9, label: 'Rack D · Patch & Backup' },
    ],
    cracUnits: [
      { id: 'CRAC-1', x: 4.35, z: -1.8, label: 'Precision AC 1' },
      { id: 'CRAC-2', x: 4.35, z: 0.6, label: 'Precision AC 2' },
    ],
    ups: { id: 'UPS-1', x: 3.9, z: 2.55, label: 'Online UPS + Battery Bank' },
    suppressionCylinder: { id: 'FM200-1', x: -4.25, z: 2.65, label: 'FM-200 Fire Suppression' },
    door: { x: -3.55, z: -3.92, width: 1.05, height: 2.15 },
    cctv: { x: -4.65, y: 2.75, z: -3.55 },
    sensorWall: { x: -4.9, y: 1.55, z: -0.8 },
    limits: {
      tempMaxC: 26,
      humidityMaxPct: 60,
      upsLoadMaxPct: 80,
    },
    simulatedTelemetry: {
      temperatureC: 21.4,
      humidityPct: 44,
      upsLoadPct: 38,
      networkStatus: 'Online (Simulated)',
    },
  };
}
