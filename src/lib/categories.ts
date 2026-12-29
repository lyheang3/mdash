import { addDaysYmd } from '../../server/time';

export const PROJECTS = [
  { slug: 'university', handle: '/university', label: 'CamTech University', shortLabel: 'University', icon: 'GraduationCap', vaultPath: '03-Work/University-Y2T1.md', featured: true },
  { slug: 'cashew-s3', handle: '/cashew-s3', label: 'Cashew Robotics · S3', shortLabel: 'Cashew S3', icon: 'Bot', vaultPath: '03-Work/Cashew-Robotics-S3.md', featured: true },
  { slug: 'homelab', handle: '/homelab', label: 'Home Lab · Nexus', shortLabel: 'Home Lab', icon: 'Server', vaultPath: '03-Work/Home-Lab-Nexus.md', featured: false },
  { slug: 'kappy', handle: '/kappy', label: 'KAPPY', shortLabel: 'KAPPY', icon: 'Briefcase', vaultPath: '03-Work/KAPPY.md', featured: false },
  { slug: 'personal', handle: '/personal', label: 'Personal', shortLabel: 'Personal', icon: 'User', vaultPath: '02-Identity/Profile.md', featured: false },
] as const;
export const WORK_AREAS = PROJECTS;
export const getProject = (slug?: string | null) => PROJECTS.find(p => p.slug === slug);

export function getWorkAreaLabel(slug?: string | null, short = false) {
  return getProject(slug)?.[short ? 'shortLabel' : 'label'] ?? slug ?? '';
}

export const CAMTECH_COURSES = [
  { code: 'FECO201', title: 'Introduction to AI', day: 'Tuesday', time: '08:30–11:30', room: 'R502',
    lecturer: 'Mr. Chhay Dechkunn', vaultPath: PROJECTS[0].vaultPath, summary: 'Tuesday · 08:30–11:30 · R502' },
  { code: 'FESE207', title: 'Software Engineering', day: 'Wednesday', time: '08:30–11:30', room: 'R501',
    lecturer: 'Ms. Pen Voneath', vaultPath: PROJECTS[0].vaultPath, summary: 'Wednesday · 08:30–11:30 · R501' },
  { code: 'FECO202', title: 'Computer Architecture & Operating Systems', day: 'Thursday', time: '08:30–11:30', room: 'R501',
    lecturer: 'Mr. Taing Tomeng', vaultPath: PROJECTS[0].vaultPath, summary: 'Thursday · 08:30–11:30 · R501' },
  { code: 'FESE206', title: 'Human–Computer Interaction · Class B', day: 'Thursday', time: '13:30–16:30', room: 'R502',
    lecturer: 'Ms. Nang Hseing Noom Khay', vaultPath: PROJECTS[0].vaultPath, summary: 'Thursday · 13:30–16:30 · R502' },
  { code: 'FECO205', title: 'Data Structures & Algorithms', day: 'Friday', time: '08:30–11:30', room: 'R502',
    lecturer: 'Mr. Chorn Sopheaktra', vaultPath: PROJECTS[0].vaultPath, summary: 'Friday · 08:30–11:30 · R502' },
] as const;

export const CASHEW_S3_MILESTONES = [
  { id: 's3-1', title: 'Review current ROS 2/Nav2 and controller code', window: 'Dec 29–30', status: 'Next',
    dependencies: ['Existing Gazebo demo'],
    deliverable: 'Explain node flow, navigation goals, movement commands and limitations without AI assistance.' },
  { id: 's3-2', title: 'Define S3 interfaces and movement states', window: 'Dec 30', status: 'Next',
    dependencies: ['S1', 'S2', 'H4'],
    deliverable: 'Agree on target message, frames, units, velocity limits, stop behavior and motor-command interface.' },
  { id: 's3-3', title: 'Verify base movement in Gazebo', window: 'Jan 4', status: 'Proposed',
    dependencies: ['S2 odometry and TF'],
    deliverable: 'Forward, reverse, turn and stop on command; no motion after stop.' },
  { id: 's3-4', title: 'Implement or refine navigation to target area', window: 'Jan 4–5', status: 'Proposed',
    dependencies: ['S1 target location', 'S2 localization'],
    deliverable: 'Nav2 reaches a goal near the target in 5/5 controlled trials without collision.' },
  { id: 's3-5', title: 'Implement final approach and alignment', window: 'Jan 5–6', status: 'Proposed',
    dependencies: ['S1 target feedback', 'S2 frames'],
    deliverable: 'In 5 controlled trials, stop within a proposed ±10 cm distance and ±10° heading tolerance; adjust to actual sensor/base capability.' },
  { id: 's3-6', title: 'Handle lost target, blocked path and timeout', window: 'Jan 8–12', status: 'Proposed',
    dependencies: ['S1 detection validity', 'S2 obstacle data'],
    deliverable: 'In each test case, robot stops safely or replans; no uncontrolled movement.' },
  { id: 's3-7', title: 'Connect velocity commands to physical base', window: 'Jan 13–14', status: 'Proposed',
    dependencies: ['H4 driver/firmware', 'H3 power', 'H2 chassis'],
    deliverable: 'Agree command limits and watchdog; first low-speed supervised test only when hardware is ready.' },
  { id: 's3-8', title: 'Run full navigation test and record results', window: 'Jan 15', status: 'Proposed',
    dependencies: ['S1', 'S2', 'H4'],
    deliverable: 'Record 5+ trials, successes, failures, time to approach, stopping error and collisions. Separate simulation from real-base results.' },
  { id: 's3-9', title: 'Prepare S3 defense demonstration', window: 'Jan 18–19', status: 'Proposed',
    dependencies: ['Test results and team review'],
    deliverable: 'Explain architecture, state transitions, controller choices, evidence and known limitations; rehearse the demo.' },
] satisfies Array<{ id: string; title: string; window: string; status: 'Next' | 'Proposed'; dependencies: string[]; deliverable: string }>;

export function parseQuickTaskInput(raw: string, todayYmd: string) {
  let projectSlug: string | null = null;
  let plannedDate: string | null = null;
  const title: string[] = [];
  for (const token of raw.trim().split(/\s+/)) {
    const project = PROJECTS.find(p => p.handle === token);
    if (project) projectSlug = project.slug;
    else if (token === '@today') plannedDate = todayYmd;
    else if (token === '@tomorrow') plannedDate = addDaysYmd(todayYmd, 1);
    else if (/^@\d{4}-\d\d-\d\d$/.test(token)) {
      try { plannedDate = addDaysYmd(token.slice(1), 0); }
      catch { title.push(token); }
    } else title.push(token);
  }
  return { title: title.join(' '), projectSlug, plannedDate };
}
