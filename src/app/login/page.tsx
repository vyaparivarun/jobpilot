import { AuthForm } from "../ui/AuthForm";
export const metadata = { title: "Sign in · JobPilot" };
export default function Page() {
  return <AuthForm mode="login" />;
}
