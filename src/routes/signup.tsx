import { createFileRoute } from "@tanstack/react-router";
import { PortalPicker } from "@/components/PortalPicker";

export const Route = createFileRoute("/signup")({ component: () => <PortalPicker signup /> });
