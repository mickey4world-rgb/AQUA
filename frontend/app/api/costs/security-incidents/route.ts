import { isCosmosConfigured } from "@/lib/server/cosmos";
import { withApiAccessLog } from "@/lib/server/api-access";
import { isNotifyEmailConfigured } from "@/lib/server/notify-email";
import { resolveSystemNotifyEmails } from "@/lib/server/notify-recipients";
import {
  listRecentIncidents,
  retryPendingIncidentReports,
} from "@/lib/server/security-incident";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * 攻撃インシデント（直近7日）。画面が30秒ごとに読む。
 * 報告未達のものはここで再送する（攻撃が止んだあとでも報告が残らないようにする）。
 */
export async function GET(request: Request) {
  if (!isCosmosConfigured()) {
    return Response.json({ error: "ServiceUnavailable" }, { status: 503 });
  }

  return withApiAccessLog(
    request,
    async () => {
      const listed = await listRecentIncidents(7);
      if (listed == null) {
        return Response.json(
          { error: "ReadFailed", message: "インシデントを取得できませんでした" },
          { status: 502 },
        );
      }
      const incidents = await retryPendingIncidentReports(listed);
      const recipients = await resolveSystemNotifyEmails().catch(() => [] as string[]);
      return Response.json(
        {
          fetchedAt: new Date().toISOString(),
          report: {
            emailConfigured: isNotifyEmailConfigured(),
            recipients: recipients.length,
          },
          incidents: incidents.map(({ sourceKeys: _keys, ...rest }) => {
            void _keys;
            return rest;
          }),
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    },
    { skipAccessLog: true },
  );
}
