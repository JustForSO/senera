import { isAbsolute, relative, resolve } from "node:path";

export function resolveWorkspacePath(projectRoot, targetPath) {
  const absoluteProjectRoot = resolve(projectRoot);
  const absoluteTargetPath = resolve(absoluteProjectRoot, targetPath);
  const relativePath = relative(absoluteProjectRoot, absoluteTargetPath);

  if (relativePath === "" || (!relativePath.startsWith("..") && !isAbsolute(relativePath))) {
    return absoluteTargetPath;
  }

  throw new Error(`Path \"${targetPath}\" must stay inside the workspace root \"${absoluteProjectRoot}\".`);
}
