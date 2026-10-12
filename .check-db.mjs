import { config } from "dotenv";
import postgres from "postgres";
config({ path: ".env.local", quiet: true });
const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });
const q = process.argv[2];
try { console.log(JSON.stringify(await sql.unsafe(q), null, 0)); } catch (e) { console.log("ERR", e.message); }
await sql.end();
