import { SKIP_LOG_ID } from "@/entities/shopping-list";
import { latestEntries, logList } from "./log-list";

const skips = logList(SKIP_LOG_ID, "skips");

export const skipsCollection = skips.collection;
export const useSkipsLoad = skips.useLoad;
export const recordSkip = skips.record;
export const removeSkip = skips.remove;
export const clearSkips = skips.clear;
export const latestSkips = latestEntries;
