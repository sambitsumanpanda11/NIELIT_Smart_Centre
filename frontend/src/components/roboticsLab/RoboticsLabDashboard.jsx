import { useState } from 'react';
import ArduinoUnoExplorer from './ArduinoUnoExplorer';
import './RoboticsLabDashboard.css';

const LAB_MODULES = [
  {
    id: 'mcu',
    number: 'Module 1',
    title: 'Electronics & Microcontroller Lab',
    status: 'live',
    phase: 'Phase 1',
    description: 'Interactive 3D Arduino Uno Rev3 Board Explorer with verified pinout, component specs, and camera controls.',
  },
  {
    id: 'circuit',
    number: 'Module 3',
    title: 'Circuit Design & Simulation',
    status: 'planned',
    phase: 'Phase 2',
    description: 'Virtual breadboard, drag-and-drop components, wire connections, electrical validation, and guided experiments.',
  },
  {
    id: 'robotics',
    number: 'Module 2',
    title: 'Robotics & Automation',
    status: 'planned',
    phase: 'Phase 3',
    description: 'Robotic arms, servo/DC/stepper motors, ultrasonic & IR sensors, and mobile robot assemblies.',
  },
  {
    id: 'iot',
    number: 'Module 4',
    title: 'IoT Laboratory',
    status: 'planned',
    phase: 'Phase 4',
    description: 'ESP32/ESP8266 modules, MQTT communication training, and software-simulated smart sensor dashboards.',
  },
  {
    id: 'drone',
    number: 'Module 5',
    title: 'Drone Technology Laboratory',
    status: 'planned',
    phase: 'Phase 5',
    description: 'Quadcopter components, flight controllers, ESCs, brushless motors, IMU/GPS modules, and assembly explorer.',
  },
  {
    id: 'learning',
    number: 'Module 6',
    title: 'Learning & Practical Experiments',
    status: 'planned',
    phase: 'Phase 6',
    description: 'Guided tutorials, component identification, quizzes, assembly challenges, and completion tracking.',
  },
];

export default function RoboticsLabDashboard() {
  const [activeModuleId, setActiveModuleId] = useState('mcu');
  const activeModule = LAB_MODULES.find((m) => m.id === activeModuleId) || LAB_MODULES[0];

  return (
    <div className="rlab-root">
      <header className="rlab-header">
        <div>
          <div className="rlab-eyebrow">NIELIT Smart Centre · Virtual Training Platform</div>
          <h2 className="rlab-title">Robotics & IoT Virtual Laboratory</h2>
          <p className="rlab-subtitle">
            Independent educational laboratory for exploring real hardware specifications, microcontrollers, circuits, and robotics systems. Currently running Phase 1 (Arduino Uno R3 Explorer).
          </p>
        </div>
        <span className="rlab-status-pill">Phase 1 · Active</span>
      </header>

      <nav className="rlab-modules-grid" aria-label="Robotics and IoT Laboratory modules">
        {LAB_MODULES.map((mod) => (
          <button
            key={mod.id}
            type="button"
            className={`rlab-module-card ${activeModuleId === mod.id ? 'active' : ''}`}
            onClick={() => setActiveModuleId(mod.id)}
          >
            <div className="rlab-module-top">
              <span className="rlab-module-num">{mod.number}</span>
              <span className={`rlab-module-state ${mod.status}`}>
                {mod.status === 'live' ? 'Live' : mod.phase}
              </span>
            </div>
            <span className="rlab-module-title">{mod.title}</span>
          </button>
        ))}
      </nav>

      {activeModuleId === 'mcu' ? (
        <ArduinoUnoExplorer />
      ) : (
        <div className="rlab-planned-card">
          <span className="rlab-badge">{activeModule.phase} · Planned</span>
          <h3>{activeModule.title}</h3>
          <p>{activeModule.description}</p>
          <p className="rlab-muted-sm">
            Not implemented yet. Awaiting approval after Phase 1 review.
          </p>
          <button
            type="button"
            className="rlab-btn-tool active"
            onClick={() => setActiveModuleId('mcu')}
          >
            Return to Arduino Uno R3 Explorer
          </button>
        </div>
      )}
    </div>
  );
}
