import type {
  CheckInPreference,
  CircleMember,
  Proposal,
  SharedMemory,
} from "../../../shared/contracts/types";

export const MOCK_CIRCLE_ID = "demo-circle-1";

export const MOCK_MEMBERS: CircleMember[] = [
  { uid: "uid_rama", role: "diarist", displayName: "Rama" },
  { uid: "uid_anya", role: "contributor", displayName: "Anya" },
];

export const MOCK_SHARED_MEMORIES: SharedMemory[] = [
  {
    id: "mem_anya_1",
    circleId: MOCK_CIRCLE_ID,
    authorId: "uid_anya",
    authorName: "Anya",
    recipientId: "uid_rama",
    category: "person",
    value:
      "Anya is your granddaughter. She lives in Pune. Shared memory: planting jasmine on the balcony.",
    source: "Anya added this family memory",
    photoUrl: null,
    approvalStatus: "approved",
    revision: 1,
  },
];

export const MOCK_PROPOSALS: Proposal[] = [
  {
    id: "prop_demo_visit_1",
    circleId: MOCK_CIRCLE_ID,
    authorId: "uid_anya",
    recipientId: "uid_rama",
    title: "Anya visits after lunch",
    startDate: "2026-11-30",
    scheduledTime: "14:00",
    zone: "Asia/Kolkata",
    source: "I might visit Sunday after lunch. Confirmed for 2:00 PM.",
    status: "pending",
    revision: 1,
  },
];

export const MOCK_PREFERENCES: CheckInPreference = {
  id: "uid_rama",
  recipientId: "uid_rama",
  mode: "fixed",
  times: ["08:30", "13:00", "17:30"],
  intervalMinutes: null,
  zone: "Asia/Kolkata",
  quietHours: { start: "21:30", end: "07:30" },
  enabled: true,
  revision: 1,
};