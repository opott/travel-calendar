import { clerkMiddleware } from "@clerk/nextjs/server";

export default clerkMiddleware();

// /api/run is called by the scheduler and checks its own secret.
export const config = { matcher: ["/((?!_next|api/run|.*\\..*).*)"] };
