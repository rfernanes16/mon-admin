import { vi } from "vitest";

// Les modules serveur importent « server-only », qui refuse d'être chargé hors de Next
vi.mock("server-only", () => ({}));
