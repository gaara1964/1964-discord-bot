import { sql } from "drizzle-orm";
import { getDb } from "@1964/database";
import type { Client } from "discord.js";

type ClaimedJob = { id:string; queue:string; payload:Record<string,unknown>; attempts:number; max_attempts:number };

export function startJobProcessor(client: Client): () => void {
  let running = false;
  const poll = async () => {
    if (running) return;
    running = true;
    try {
      const rows = await getDb().execute(sql`
        WITH candidate AS (
          SELECT id FROM jobs
          WHERE (status='pending' AND available_at <= now())
             OR (status='processing' AND locked_until < now())
          ORDER BY available_at ASC
          LIMIT 1
          FOR UPDATE SKIP LOCKED
        )
        UPDATE jobs AS job
        SET status='processing', attempts=job.attempts+1,
            locked_until=now()+interval '60 seconds', updated_at=now()
        FROM candidate
        WHERE job.id=candidate.id
        RETURNING job.id,job.queue,job.payload,job.attempts,job.max_attempts
      `) as unknown as ClaimedJob[];
      const job = rows[0];
      if (!job) return;

      try {
        await processJob(job,client);
        await getDb().execute(sql`UPDATE jobs SET status='completed',locked_until=NULL,updated_at=now() WHERE id=${job.id}`);
      } catch (error) {
        const message = error instanceof Error ? error.message.slice(0,2000) : "Unknown job error";
        if (job.attempts >= job.max_attempts) {
          await getDb().execute(sql`UPDATE jobs SET status='dead',locked_until=NULL,last_error=${message},updated_at=now() WHERE id=${job.id}`);
        } else {
          const delay = Math.min(3600,2 ** job.attempts * 5);
          await getDb().execute(sql`UPDATE jobs SET status='pending',locked_until=NULL,available_at=now()+(${delay} * interval '1 second'),last_error=${message},updated_at=now() WHERE id=${job.id}`);
        }
      }
    } catch (error) {
      console.error("[jobs] poll failed",error);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void poll(),5000);
  void poll();
  return () => clearInterval(timer);
}

async function processJob(job:ClaimedJob,client:Client):Promise<void> {
  if(job.queue === "send_message") {
    const channelId = String(job.payload.channelId ?? "");
    const content = String(job.payload.content ?? "");
    if(!channelId || !content) throw new Error("send_message requires channelId and content");
    const channel = await client.channels.fetch(channelId);
    if(!channel?.isTextBased() || !("send" in channel)) throw new Error("Target channel is not text-based");
    await channel.send({content});
    return;
  }
  throw new Error(`Unsupported job queue: ${job.queue}`);
}
