import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { Landing } from "./ui/Landing";

export const dynamic = "force-dynamic";

export default async function Home() {
  const s = await getSession().catch(() => null);
  if (s) redirect("/app");
  return <Landing />;
}
