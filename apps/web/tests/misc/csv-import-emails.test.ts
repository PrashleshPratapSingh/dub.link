import { expect, it, vi } from "vitest";
import { sendCsvImportEmails } from "../../app/(ee)/api/cron/import/csv/utils";

const sendEmail = vi.hoisted(() => vi.fn());

vi.mock("@dub/email", () => ({ sendEmail }));
vi.mock("@dub/email/templates/links-imported", () => ({ default: vi.fn() }));
vi.mock("@dub/email/templates/links-import-errors", () => ({
  default: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    project: {
      findUnique: async () => ({
        users: [{ user: { email: "owner@example.com" } }],
      }),
    },
  },
}));

it("waits for both notifications on a partially successful import", async () => {
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  sendEmail.mockResolvedValueOnce(undefined).mockReturnValueOnce(pending);
  const done = vi.fn();
  const result = sendCsvImportEmails({
    workspaceId: "ws_test",
    count: 1,
    domains: ["example.com"],
    errorLinks: [{ domain: "example.com", key: "taken", error: "Duplicate" }],
  }).then(done);

  await vi.waitFor(() => expect(sendEmail).toHaveBeenCalledTimes(2));
  expect(done).not.toHaveBeenCalled();
  finish();
  await result;
  expect(done).toHaveBeenCalledOnce();
});

it("allows import cleanup after a notification fails", async () => {
  const error = new Error("Delivery failed");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    sendEmail.mockRejectedValueOnce(error);
    await sendCsvImportEmails({
      workspaceId: "ws_test",
      count: 1,
      domains: ["example.com"],
      errorLinks: [],
    });
    expect(log).toHaveBeenCalledWith(
      "Failed to send CSV import notification",
      error,
    );
  } finally {
    log.mockRestore();
  }
});
