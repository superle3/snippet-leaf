import { execSync } from "child_process";

export function execInherit(command: string) {
    execSync(command, { stdio: "inherit" });
}
