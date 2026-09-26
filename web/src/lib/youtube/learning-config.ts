export const youtubeLearningCheckpointWindows = {
  "24h": {
    minAgeHours: 20,
    maxAgeHours: 30,
  },
  "72h": {
    minAgeHours: 60,
    maxAgeHours: 84,
  },
  "7d": {
    minAgeHours: 156,
    maxAgeHours: 180,
  },
} as const;

export type YouTubeLearningCheckpoint =
  keyof typeof youtubeLearningCheckpointWindows;
