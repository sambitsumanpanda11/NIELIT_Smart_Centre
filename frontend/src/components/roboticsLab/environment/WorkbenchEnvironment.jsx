import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  createEsdMatTexture,
  createPegboardTexture,
  createPropLcdTexture,
  createWoodBenchTextures,
} from './workbenchTextures';
import {
  BoardStandoffs,
  BreadboardProp,
  DeskLampProp,
  LabPegboardBackdrop,
  MultimeterProp,
  SolderingStationProp,
  ToolsAndCableProps,
  WorkbenchSurface,
} from './workbenchProps';

/**
 * Procedural electronics workbench environment supporting three modes:
 * - 'clean'    : No bench/props (minimal studio view)
 * - 'showcase' : Full lab bench with ESD mat, pegboard, soldering station, multimeter, breadboard, tools & warm lamp
 * - 'assembly' : Focused bench with ESD mat, standoffs, tools & breadboard (minimal background clutter)
 *
 * Camera-aware visibility: Automatically hides the bench & props when the camera goes
 * below the PCB (e.g., Rear/Bottom view) so all 72 solder joints stay 100% unobstructed.
 */
export default function WorkbenchEnvironment({ mode = 'showcase' }) {
  const groupRef = useRef(null);
  const { camera } = useThree();

  const textures = useMemo(() => {
    const wood = createWoodBenchTextures();
    return {
      wood,
      esdMat: createEsdMatTexture(),
      pegboard: createPegboardTexture(),
      stationLcd: createPropLcdTexture('350°C', 'ILLUSTRATIVE'),
      meterLcd: createPropLcdTexture('0.00 V', 'ILLUSTRATIVE'),
    };
  }, []);

  useEffect(() => () => {
    textures.wood.map.dispose();
    textures.wood.bumpMap.dispose();
    textures.esdMat.dispose();
    textures.pegboard.dispose();
    textures.stationLcd.dispose();
    textures.meterLcd.dispose();
  }, [textures]);

  // Zero-re-render camera-aware visibility check: hides workbench when viewing underside
  useFrame(() => {
    if (!groupRef.current) return;
    groupRef.current.visible = camera.position.y >= -0.05;
  });

  if (mode === 'clean') return null;

  const isShowcase = mode === 'showcase';

  return (
    <group ref={groupRef} name="robotics-lab-workbench-env">
      <BoardStandoffs />
      <WorkbenchSurface woodTextures={textures.wood} esdMatTex={textures.esdMat} />
      {isShowcase && <LabPegboardBackdrop pegboardTex={textures.pegboard} />}
      {isShowcase && <SolderingStationProp lcdTex={textures.stationLcd} />}
      {isShowcase && <MultimeterProp lcdTex={textures.meterLcd} />}
      <BreadboardProp />
      <ToolsAndCableProps showCable={isShowcase} />
      {isShowcase && <DeskLampProp />}
    </group>
  );
}
