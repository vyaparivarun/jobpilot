import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { Dashboard } from "../ui/Dashboard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard · JobPilot" };

export default async function AppPage() {
  const s = await getSession();
  if (!s) redirect("/login");
  return <Dashboard />;
}
