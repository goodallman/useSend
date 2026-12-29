import { expect, it, vi } from "vitest";
import { CampaignSchedulerService } from "./campaign-scheduler-job";
import { DEFAULT_QUEUE_OPTIONS } from "../queue/queue-constants";

const upsert = vi.hoisted(() => vi.fn());

vi.mock("bullmq", () => ({
  Queue: class {
    upsertJobScheduler = upsert;
  },
  Worker: class {},
}));
vi.mock("../redis", () => ({ getRedis: () => ({}), BULL_PREFIX: "test" }));
vi.mock("../queue/bullmq-context", () => ({ createWorkerHandler: vi.fn() }));
vi.mock("../service/campaign-service", () => ({ CampaignBatchService: {} }));
vi.mock("../db", () => ({ db: {} }));

it("reuses the campaign scheduler ID and 1.5 second interval on restart", async () => {
  await CampaignSchedulerService.start();
  await CampaignSchedulerService.start();

  expect(upsert).toHaveBeenCalledTimes(2);
  for (const call of upsert.mock.calls) {
    expect(call).toEqual([
      "campaign-scheduler",
      { every: 1500 },
      { name: "tick", data: {}, opts: DEFAULT_QUEUE_OPTIONS },
    ]);
  }
});
