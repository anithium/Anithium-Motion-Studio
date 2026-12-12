import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { WorkspaceAuthGate } from "./workspace-auth-gate";

export const metadata: Metadata = {
  title: "Anithium Motion Studio",
  description: "An internal motion-design and short-form video production workspace.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <html lang="en"><body><WorkspaceAuthGate>{children}</WorkspaceAuthGate></body></html>;
}
