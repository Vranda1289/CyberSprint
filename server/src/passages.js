/**
 * CyberSprint Authoritative Server Passage Pool
 * Self-contained inside server/ so Render deployment (Root Directory: server)
 * has zero external relative dependencies.
 */

export const SERVER_PASSAGES = [
  {
    id: 'cb-001',
    category: 'cyberpunk_racing',
    title: 'Neon Rain',
    text: 'Neon beams slice through midnight rain as hovercraft engines roar. We weave between chrome spires, chasing the electric pulse of the lower grid before dawn breaks.',
  },
  {
    id: 'cb-002',
    category: 'cyberpunk_racing',
    title: 'Turbine Whine',
    text: 'Turbines whine as liquid coolant sprays across the manifold. The telemetry stream blinks green, locked onto the high-speed orbital bypass above Neo Shinjuku tonight.',
  },
  {
    id: 'cb-003',
    category: 'cyberpunk_racing',
    title: 'Synthetic Asphalt',
    text: 'Synthetic asphalt reflects purple neon signs while five rivals draft behind. Push the thruster past safety margins and feel the chassis vibrate with raw kinetic power.',
  },
  {
    id: 'cb-004',
    category: 'cyberpunk_racing',
    title: 'Overdrive Capacitor',
    text: 'Warning lights flash crimson along the bulkhead, but the overdrive capacitor is holding steady. Hit the apex hard, engage vector thrusters, and surge past the leader.',
  },
  {
    id: 'cb-005',
    category: 'cyberpunk_racing',
    title: 'Data Relay',
    text: 'Data packets fly through optical relays at light speed. Every keypress sparks ignition in the combustion chamber, launching your sleek racer through the data tunnel.',
  },
  {
    id: 'cb-006',
    category: 'cyberpunk_racing',
    title: 'Visor Slashing',
    text: 'Rain slashes against the cockpit visor as we hit maximum velocity. The skyline blurs into streaks of amber and cyan, leaving rival racers choking on our plasma trail.',
  },
  {
    id: 'cb-007',
    category: 'cyberpunk_racing',
    title: 'Sector Seven',
    text: 'Engage magnetic dampeners before the hairpin turn on sector seven. The AI drones are closing the gap, but flawless cadence on the controls will preserve our lead.',
  },
  {
    id: 'cb-008',
    category: 'cyberpunk_racing',
    title: 'Digital Pulse',
    text: 'A digital pulse surges through the steering column. Cybernetic reflexes take over as the tachometer redlines, cutting cleanly through the smog of the industrial sector.',
  },
  {
    id: 'cb-009',
    category: 'cyberpunk_racing',
    title: 'Twin Turbines',
    text: 'Holographic billboards flicker overhead as the sprint reaches its final stretch. Grip the wheel, maintain clean rhythm, and let the twin turbines scream down the track.',
  },
  {
    id: 'cb-010',
    category: 'cyberpunk_racing',
    title: 'Neural Link',
    text: 'The neural interface synchronizes with the engine core. Every keystroke commands absolute precision, shaving precious milliseconds off our lap time on the dark circuit.',
  },
  {
    id: 'cb-011',
    category: 'cyberpunk_racing',
    title: 'Ceramic Apex',
    text: 'Friction burns hot along the ceramic brake pads as we slide around the final chicane. Five machines rumble in pursuit, but our line through the apex is immaculate.',
  },
  {
    id: 'cb-012',
    category: 'cyberpunk_racing',
    title: 'Underground League',
    text: 'Underground street leagues run on pure adrenaline and cold logic. Read the track surface, anticipate the draft, and trigger the booster gate to seize first place.',
  },
  {
    id: 'cb-013',
    category: 'cyberpunk_racing',
    title: 'Canal Bridge Leap',
    text: 'Zero gravity dampeners fail for a split second as the racer leaps over the canal bridge. Land cleanly on all four skids and accelerate toward the glowing beacon.',
  },
  {
    id: 'cb-014',
    category: 'cyberpunk_racing',
    title: 'Static Whispers',
    text: 'Static whispers across the comms channel while the neon finish line looms ahead. Keep your fingers moving with machine speed, trust the algorithm, and claim victory.',
  },
  {
    id: 'cb-015',
    category: 'cyberpunk_racing',
    title: 'Undercity Canyon',
    text: 'Deep in the undercity canyons, speed is the only currency that matters. Nitro injectors purge with a sharp hiss, vaulting the cyber chassis into the winner circle.',
  },
  {
    id: 'th-001',
    category: 'tech_humor',
    title: 'The Missing Semicolon',
    text: 'There are two types of software engineers: those who have spent four hours hunting a catastrophic runtime exception caused by a missing semicolon, and those who are lying about it.',
  },
  {
    id: 'th-004',
    category: 'tech_humor',
    title: 'Git Commit Poetry',
    text: "The first commit is named 'Initial architecture setup'. The forty-seventh commit is named 'please work I am begging you'. The final commit is simply named 'fixed typo in config'.",
  },
  {
    id: 'th-009',
    category: 'tech_humor',
    title: 'The Rubber Duck',
    text: 'Explaining my algorithm line by line to a hollow yellow plastic bath toy feels ridiculous until minute seven, when the toy silently reveals that I inverted my boolean condition.',
  },
  {
    id: 'gc-001',
    category: 'gaming_culture',
    title: 'The Competitive Posture',
    text: 'Leaning forward in your gaming chair with your elbows planted on your knees is the universal biological signal that leisure time is over and try-hard mode has officially engaged.',
  },
  {
    id: 'gc-005',
    category: 'gaming_culture',
    title: 'The Apex Drift',
    text: 'Clipping the apex on a neon track while five rival racers draft in your slipstream requires icy calm. One errant twitch on the steering column sends your hovercar into the retaining wall.',
  },
  {
    id: 'gc-007',
    category: 'gaming_culture',
    title: 'The Mechanical Keyboard Symphony',
    text: 'Typing at one hundred words per minute on clicky mechanical switches sounds less like typing and more like a tactical squad executing a dynamic entry through plate glass.',
  },
  {
    id: 'gc-009',
    category: 'gaming_culture',
    title: 'The Silent Carry',
    text: 'Every multiplayer lobby features one quiet teammate with no microphone who never types in chat, never complains, and single-handedly carries the entire squad to victory.',
  },
];

/**
 * Selects a random passage from the server pool, avoiding consecutive repeats.
 * @param {string|null} previousPassageId
 * @returns {{ id: string, category: string, title: string, text: string }}
 */
export function getRandomServerPassage(previousPassageId = null) {
  const pool = previousPassageId
    ? SERVER_PASSAGES.filter((p) => p.id !== previousPassageId)
    : SERVER_PASSAGES;
  const eligible = pool.length > 0 ? pool : SERVER_PASSAGES;
  const index = Math.floor(Math.random() * eligible.length);
  return { ...eligible[index] };
}
