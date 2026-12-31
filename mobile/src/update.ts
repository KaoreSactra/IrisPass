// Procura um APK mais novo nos releases do GitHub. O Android só instala se a assinatura for a mesma.
import pkg from "../../package.json"
import { token } from "../../src/main/github"
import { Secure } from "./native"

const { owner, repo } = pkg.build.publish[0]!
export const VERSION = pkg.version

export interface Update {
  version: string
  url: string
}

interface Release {
  draft: boolean
  prerelease: boolean
  assets: { name: string; url: string }[]
}

const number = (version: string): number =>
  version.split(".").reduce((total, part) => total * 1000 + Number(part), 0)

async function releases(auth: string | null): Promise<Response> {
  return fetch(
    `https://api.github.com/repos/${owner}/${repo}/releases?per_page=15`,
    {
      headers: {
        Accept: "application/vnd.github+json",
        ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    },
  )
}

export async function findUpdate(): Promise<Update | null> {
  const auth = await token().catch(() => null)
  let response = await releases(auth)
  // Token sem acesso a este repositório: tenta como público.
  if (!response.ok && auth) response = await releases(null)
  if (!response.ok)
    throw new Error(
      `Sem acesso a ${owner}/${repo}: inclua esse repositório no token (Contents: Read)`,
    )
  let best: Update | null = null
  for (const release of (await response.json()) as Release[]) {
    if (release.draft || release.prerelease) continue
    for (const asset of release.assets) {
      const version = /^Iris-Pass-Android-(\d+\.\d+\.\d+)\.apk$/.exec(
        asset.name,
      )?.[1]
      if (version && number(version) > number(best?.version ?? VERSION))
        best = { version, url: asset.url }
    }
  }
  return best
}

export async function install(update: Update): Promise<void> {
  await Secure.install({
    url: update.url,
    token: (await token().catch(() => null)) ?? "",
  })
}
