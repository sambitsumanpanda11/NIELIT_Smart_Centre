import React from 'react';

/**
 * Recognisable procedural Three.js models for VLSI Lab sample items.
 * Visual display only — never counted in database, tables, CSV, or loans.
 * Every model's local origin sits at y = 0 (bottom flush with bench top or floor).
 */

export function FpgaBoardModel({ variant = 'basys3', color = '#0f766e', isSample = false }) {
  const matOpts = isSample ? { transparent: true, opacity: 0.72 } : {};
  const pcbW = variant === 'nexys' ? 0.62 : variant === 'zybo' ? 0.58 : variant === 'cpld' ? 0.64 : 0.54;
  const pcbD = variant === 'cpld' ? 0.44 : 0.38;
  const chipSize = variant === 'cyclone' ? 0.17 : 0.14;
  const pcbColor =
    variant === 'basys3' ? '#0f766e'
      : variant === 'nexys' ? '#0369a1'
        : variant === 'zybo' ? '#15803d'
          : variant === 'cyclone' ? '#1e3a8a'
            : '#334155';

  return (
    <group>
      {/* PCB */}
      <mesh position={[0, 0.02, 0]} castShadow receiveShadow>
        <boxGeometry args={[pcbW, 0.04, pcbD]} />
        <meshStandardMaterial color={isSample ? pcbColor : color} roughness={0.45} {...matOpts} />
      </mesh>
      {/* Main FPGA / SoC package */}
      <mesh position={[0, 0.055, -0.02]} castShadow>
        <boxGeometry args={[chipSize, 0.03, chipSize]} />
        <meshStandardMaterial color="#111827" roughness={0.35} {...matOpts} />
      </mesh>
      {/* Slide switches row along front */}
      {Array.from({ length: variant === 'basys3' || variant === 'nexys' ? 6 : 4 }).map((_, i, arr) => {
        const sx = -pcbW * 0.32 + (i * pcbW * 0.64) / Math.max(1, arr.length - 1);
        return (
          <mesh key={i} position={[sx, 0.05, pcbD * 0.34]}>
            <boxGeometry args={[0.045, 0.025, 0.045]} />
            <meshStandardMaterial color="#e2e8f0" {...matOpts} />
          </mesh>
        );
      })}
      {/* 7-segment display (Basys 3 / Nexys / CPLD) */}
      {(variant === 'basys3' || variant === 'nexys' || variant === 'cpld') && (
        <mesh position={[-pcbW * 0.24, 0.048, -pcbD * 0.2]}>
          <boxGeometry args={[0.16, 0.018, 0.075]} />
          <meshStandardMaterial color="#dc2626" emissive="#991b1b" emissiveIntensity={0.25} {...matOpts} />
        </mesh>
      )}
      {/* HDMI / Ethernet / USB ports on rear edge */}
      <mesh position={[pcbW * 0.22, 0.065, -pcbD * 0.38]}>
        <boxGeometry args={[0.12, 0.05, 0.08]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.75} roughness={0.25} {...matOpts} />
      </mesh>
      {variant === 'zybo' && (
        <mesh position={[-pcbW * 0.18, 0.08, -pcbD * 0.38]}>
          <boxGeometry args={[0.14, 0.08, 0.12]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.25} {...matOpts} />
        </mesh>
      )}
      {/* Pmod / header rails */}
      <mesh position={[-pcbW * 0.44, 0.055, 0]}>
        <boxGeometry args={[0.045, 0.035, pcbD * 0.65]} />
        <meshStandardMaterial color="#0f172a" {...matOpts} />
      </mesh>
      <mesh position={[pcbW * 0.44, 0.055, 0]}>
        <boxGeometry args={[0.045, 0.035, pcbD * 0.65]} />
        <meshStandardMaterial color="#0f172a" {...matOpts} />
      </mesh>
    </group>
  );
}

export function EmbeddedBoardModel({ variant = 'arm', color = '#0284c7', isSample = false }) {
  const matOpts = isSample ? { transparent: true, opacity: 0.72 } : {};
  const baseColor = variant === 'arm' ? '#1d4ed8' : variant === 'dsp' ? '#7c3aed' : '#b45309';

  return (
    <group>
      {/* Trainer base PCB */}
      <mesh position={[0, 0.025, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.58, 0.05, 0.42]} />
        <meshStandardMaterial color={isSample ? baseColor : color} roughness={0.45} {...matOpts} />
      </mesh>
      {/* LCD module for ARM/DSP trainer */}
      {variant !== 'adcdac' && (
        <mesh position={[-0.1, 0.075, -0.06]}>
          <boxGeometry args={[0.24, 0.045, 0.13]} />
          <meshStandardMaterial color="#16a34a" emissive="#15803d" emissiveIntensity={0.22} {...matOpts} />
        </mesh>
      )}
      {/* Main IC */}
      <mesh position={[0.14, 0.065, -0.04]}>
        <boxGeometry args={[0.15, 0.032, 0.15]} />
        <meshStandardMaterial color="#111827" roughness={0.35} {...matOpts} />
      </mesh>
      {/* Keypad / BNC / terminal blocks */}
      {variant === 'adcdac' ? (
        [-0.18, -0.06, 0.06, 0.18].map((x, i) => (
          <mesh key={i} position={[x, 0.08, 0.12]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.032, 0.032, 0.06, 12]} />
            <meshStandardMaterial color="#cbd5e1" metalness={0.8} roughness={0.25} {...matOpts} />
          </mesh>
        ))
      ) : (
        <mesh position={[0.06, 0.065, 0.12]}>
          <boxGeometry args={[0.3, 0.03, 0.11]} />
          <meshStandardMaterial color="#334155" {...matOpts} />
        </mesh>
      )}
    </group>
  );
}

export function InstrumentModel({ variant = 'oscilloscope', color = '#0f766e', isSample = false }) {
  const matOpts = isSample ? { transparent: true, opacity: 0.78 } : {};
  const screenColor =
    variant === 'oscilloscope' ? '#0ea5e9'
      : variant === 'spectrum' ? '#22c55e'
        : variant === 'funcgen' ? '#f59e0b'
          : variant === 'dcsupply' ? '#ef4444'
            : '#38bdf8';

  const bodyW = variant === 'logic' ? 0.42 : 0.56;
  const bodyH = variant === 'logic' ? 0.14 : 0.34;
  const bodyD = variant === 'logic' ? 0.28 : 0.32;

  return (
    <group>
      {/* Main chassis */}
      <mesh position={[0, bodyH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[bodyW, bodyH, bodyD]} />
        <meshStandardMaterial color={isSample ? '#e2e8f0' : color} roughness={0.45} {...matOpts} />
      </mesh>
      {/* Front bezel */}
      <mesh position={[0, bodyH / 2, bodyD / 2 + 0.008]}>
        <boxGeometry args={[bodyW - 0.04, bodyH - 0.04, 0.015]} />
        <meshStandardMaterial color="#334155" roughness={0.5} {...matOpts} />
      </mesh>
      {/* Screen */}
      {variant !== 'logic' && (
        <mesh position={[-bodyW * 0.16, bodyH * 0.56, bodyD / 2 + 0.018]}>
          <boxGeometry args={[bodyW * 0.48, bodyH * 0.56, 0.01]} />
          <meshStandardMaterial color={screenColor} emissive={screenColor} emissiveIntensity={0.28} {...matOpts} />
        </mesh>
      )}
      {/* Rotary knobs */}
      {variant !== 'logic' && [0.11, 0.21].map((ky, row) => (
        <mesh key={row} position={[bodyW * 0.26, ky, bodyD / 2 + 0.032]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.036, 0.04, 0.045, 14]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.5} roughness={0.4} {...matOpts} />
        </mesh>
      ))}
      {/* BNC / banana ports along lower front */}
      {[-0.18, -0.06, 0.06].map((px, i) => (
        <mesh key={i} position={[px, 0.06, bodyD / 2 + 0.025]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.022, 0.022, 0.03, 10]} />
          <meshStandardMaterial color={variant === 'dcsupply' && i === 0 ? '#dc2626' : '#cbd5e1'} metalness={0.7} {...matOpts} />
        </mesh>
      ))}
    </group>
  );
}

export function SwitchModel({ color = '#334155', isSample = false }) {
  const matOpts = isSample ? { transparent: true, opacity: 0.78 } : {};
  return (
    <group>
      <mesh position={[0, 0.08, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.88, 0.16, 0.44]} />
        <meshStandardMaterial color={color} metalness={0.55} roughness={0.4} {...matOpts} />
      </mesh>
      {/* Ethernet port strip */}
      {Array.from({ length: 8 }).map((_, i) => (
        <mesh key={i} position={[-0.32 + i * 0.09, 0.08, 0.228]}>
          <boxGeometry args={[0.055, 0.055, 0.012]} />
          <meshStandardMaterial color="#0f172a" {...matOpts} />
        </mesh>
      ))}
      {/* Status LEDs */}
      <mesh position={[0.38, 0.1, 0.228]}>
        <boxGeometry args={[0.035, 0.02, 0.01]} />
        <meshStandardMaterial color="#22c55e" emissive="#16a34a" emissiveIntensity={0.6} {...matOpts} />
      </mesh>
    </group>
  );
}

export function PrinterModel({ color = '#cbd5e1', isSample = false }) {
  const matOpts = isSample ? { transparent: true, opacity: 0.78 } : {};
  return (
    <group>
      <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.68, 0.36, 0.56]} />
        <meshStandardMaterial color={color} roughness={0.55} {...matOpts} />
      </mesh>
      {/* Paper tray */}
      <mesh position={[0, 0.05, 0.34]}>
        <boxGeometry args={[0.46, 0.03, 0.18]} />
        <meshStandardMaterial color="#f8fafc" {...matOpts} />
      </mesh>
      {/* Control panel */}
      <mesh position={[0.18, 0.37, 0.16]}>
        <boxGeometry args={[0.2, 0.03, 0.12]} />
        <meshStandardMaterial color="#0f172a" {...matOpts} />
      </mesh>
    </group>
  );
}

export function ServerRackFloorModel({ color = '#1e293b', isSample = false }) {
  const matOpts = isSample ? { transparent: true, opacity: 0.8 } : {};
  return (
    <group>
      {/* Full floor-standing rack cabinet (y=0 bottom) */}
      <mesh position={[0, 0.92, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.92, 1.84, 0.88]} />
        <meshStandardMaterial color={color} metalness={0.55} roughness={0.42} {...matOpts} />
      </mesh>
      {/* Blade bay lines + green LEDs */}
      {[0.38, 0.72, 1.06, 1.4, 1.66].map((y, i) => (
        <group key={i}>
          <mesh position={[0, y, 0.448]}>
            <boxGeometry args={[0.76, 0.18, 0.02]} />
            <meshStandardMaterial color="#334155" metalness={0.4} {...matOpts} />
          </mesh>
          <mesh position={[0.3, y, 0.462]}>
            <boxGeometry args={[0.04, 0.025, 0.01]} />
            <meshStandardMaterial color="#22c55e" emissive="#16a34a" emissiveIntensity={0.65} {...matOpts} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function UpsFloorModel({ color = '#0f172a', isSample = false }) {
  const matOpts = isSample ? { transparent: true, opacity: 0.8 } : {};
  return (
    <group>
      {/* Floor-standing Online UPS tower (y=0 bottom) */}
      <mesh position={[0, 0.56, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.48, 1.12, 0.72]} />
        <meshStandardMaterial color={color} roughness={0.45} metalness={0.35} {...matOpts} />
      </mesh>
      {/* LCD status display */}
      <mesh position={[0, 0.88, 0.368]}>
        <boxGeometry args={[0.24, 0.14, 0.015]} />
        <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={0.45} {...matOpts} />
      </mesh>
      {/* Front intake vents */}
      {[0.24, 0.38, 0.52, 0.66].map((y, i) => (
        <mesh key={i} position={[0, y, 0.366]}>
          <boxGeometry args={[0.36, 0.03, 0.012]} />
          <meshStandardMaterial color="#475569" {...matOpts} />
        </mesh>
      ))}
    </group>
  );
}

export function renderVlsiModel(modelType, { color, isSample = false } = {}) {
  switch (modelType) {
    case 'basys3':
    case 'nexys':
    case 'zybo':
    case 'cyclone':
    case 'cpld':
      return <FpgaBoardModel variant={modelType} color={color} isSample={isSample} />;
    case 'arm':
    case 'dsp':
    case 'adcdac':
      return <EmbeddedBoardModel variant={modelType} color={color} isSample={isSample} />;
    case 'oscilloscope':
    case 'logic':
    case 'funcgen':
    case 'spectrum':
    case 'dcsupply':
      return <InstrumentModel variant={modelType} color={color} isSample={isSample} />;
    case 'switch':
      return <SwitchModel color={color} isSample={isSample} />;
    case 'printer':
      return <PrinterModel color={color} isSample={isSample} />;
    case 'server':
      return <ServerRackFloorModel color={color} isSample={isSample} />;
    case 'ups':
      return <UpsFloorModel color={color} isSample={isSample} />;
    default:
      return <InstrumentModel variant="oscilloscope" color={color} isSample={isSample} />;
  }
}
