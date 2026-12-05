import { auth } from "@clerk/nextjs/server";

export async function viewer() {
  const { userId } = await auth();
  return { userId, isOwner: !!userId && userId === process.env.ALLOWED_USER_ID };
}
