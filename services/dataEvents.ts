import { EventService } from "./eventService.ts";

export type DataUpdatePayload = {
  stats?: boolean;
  trends?: boolean;
  keywords?: boolean;
  designs?: boolean;
  publishedDesigns?: boolean;
  printify?: boolean;
  apiKeys?: boolean;
  reason?: string;
};

export function emitDataUpdate(payload: DataUpdatePayload) {
  EventService.emit("data_update", payload);
}
