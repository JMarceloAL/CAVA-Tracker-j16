#!/usr/bin/env node
// scripts/release.mjs
//
// Publica uma versão nova do app nas Releases do GitHub, onde o
// atualizador do app (src/services/AppUpdate.ts) a encontra.
//
// Fluxo:
//   1. sobe "version" no app.json (ex: 1.0.11)
//   2. eas build -p android --profile preview
//   3. npm run release -- --notes "O que mudou"
//
// O script pega o último build Android "preview" finalizado no EAS,
// baixa o APK, gera o latest.json (versão, URL, tamanho, MD5) e cria a
// Release com o GitHub CLI (gh). Sem o gh, deixa os arquivos prontos
// em dist/release/<tag>/ para anexar à mão em github.com.
//
// Opções:
//   --notes "texto"      notas da versão (aparecem no aviso do app)
//   --notes-file arq     lê as notas de um arquivo
//   --build-id ID        usa um build específico do EAS em vez do último
//   --apk arq.apk        usa um APK local (build com gradle) em vez do EAS;
//                        exige --version-code e --version-name
//   --mandatory          versão obrigatória: o app não deixa adiar
//   --draft              cria a Release como rascunho (o app não vê)
//   --dry-run            só prepara os arquivos, não publica
//
// Forks: o repositório vem do "git remote origin". No app, aponte
// EXPO_PUBLIC_UPDATE_URL para
//   https://github.com/<usuario>/<repo>/releases/latest/download/latest.json

import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const APK_PREFIX = 'cava-tj16';

function fail(message) {
    console.error(`\n✗ ${message}`);
    process.exit(1);
}

function parseArgs(argv) {
    const args = {
        notes: null, notesFile: null, buildId: null, apk: null, versionCode: null, versionName: null,
        mandatory: false, draft: false, dryRun: false,
    };

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        const next = () => argv[++i] ?? fail(`${arg} precisa de um valor.`);

        if (arg === '--notes') args.notes = next();
        else if (arg === '--notes-file') args.notesFile = next();
        else if (arg === '--build-id') args.buildId = next();
        else if (arg === '--apk') args.apk = next();
        else if (arg === '--version-code') args.versionCode = Number(next());
        else if (arg === '--version-name') args.versionName = next();
        else if (arg === '--mandatory') args.mandatory = true;
        else if (arg === '--draft') args.draft = true;
        else if (arg === '--dry-run') args.dryRun = true;
        else fail(`Opção desconhecida: ${arg}`);
    }

    return args;
}

function eas(...args) {
    // build:view não aceita --non-interactive (o eas-cli recusa a opção).
    const flags = args[0] === 'build:view' ? ['--json'] : ['--json', '--non-interactive'];

    const out = execFileSync('npx', ['--no-install', 'eas', ...args, ...flags], {
        cwd: ROOT,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'inherit'],
    });

    return JSON.parse(out);
}

function getBuild(buildId) {
    if (buildId) {
        return eas('build:view', buildId);
    }

    const [build] = eas(
        'build:list',
        '--platform', 'android',
        '--build-profile', 'preview',
        '--status', 'finished',
        '--limit', '1',
    );

    if (!build) {
        fail('Nenhum build Android "preview" finalizado no EAS. Rode: eas build -p android --profile preview');
    }

    return build;
}

function getGithubRepo() {
    const remote = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: ROOT, encoding: 'utf8' }).trim();
    const match = remote.match(/github\.com[:/]([^/]+)\/(.+?)(\.git)?$/);

    if (!match) {
        fail(`O remote "origin" não é do GitHub: ${remote}`);
    }

    return { owner: match[1], repo: match[2] };
}

async function fetchPublishedVersionCode({ owner, repo }) {
    try {
        const response = await fetch(`https://github.com/${owner}/${repo}/releases/latest/download/latest.json`);

        if (!response.ok) {
            return null;
        }

        return Number((await response.json()).versionCode) || null;
    } catch {
        return null;
    }
}

async function download(url, destination) {
    const response = await fetch(url);

    if (!response.ok) {
        fail(
            `Download do APK falhou (${response.status}): ${url}\n` +
            '  Artefatos do EAS expiram depois de alguns dias; gere um build novo.'
        );
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    writeFileSync(destination, buffer);

    return buffer;
}

function hasGh() {
    return spawnSync('gh', ['--version'], { stdio: 'ignore' }).status === 0;
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    const github = getGithubRepo();

    const notes = args.notesFile ? readFileSync(args.notesFile, 'utf8').trim() : args.notes?.trim() ?? '';

    let apkSource;
    let versionName;
    let versionCode;

    if (args.apk) {
        if (!Number.isInteger(args.versionCode) || !args.versionName) {
            fail('--apk exige --version-code e --version-name (os mesmos do build).');
        }

        apkSource = resolve(args.apk);
        versionName = args.versionName;
        versionCode = args.versionCode;
    } else {
        console.log('→ Buscando build no EAS…');
        const build = getBuild(args.buildId);

        apkSource = build.artifacts?.buildUrl;
        versionName = build.appVersion;
        versionCode = Number(build.appBuildVersion);

        if (build.status !== 'FINISHED' || !apkSource?.endsWith('.apk')) {
            fail(`O build ${build.id} não tem APK pronto (perfil "${build.buildProfile}", status ${build.status}).`);
        }

        console.log(`  build ${build.id}: versão ${versionName} (versionCode ${versionCode})`);
    }

    const published = await fetchPublishedVersionCode(github);

    if (published !== null && versionCode <= published) {
        fail(
            `O versionCode ${versionCode} não é maior que o publicado (${published}). ` +
            'Os celulares não veriam esta versão. Gere um build novo (autoIncrement no perfil preview).'
        );
    }

    const tag = `v${versionName}`;
    const apkName = `${APK_PREFIX}-${versionName}.apk`;
    const outDir = join(ROOT, 'dist', 'release', tag);
    mkdirSync(outDir, { recursive: true });

    const apkPath = join(outDir, apkName);
    let apk;

    if (args.apk) {
        apk = readFileSync(apkSource);
        writeFileSync(apkPath, apk);
    } else {
        console.log('→ Baixando APK…');
        apk = await download(apkSource, apkPath);
    }

    const latest = {
        versionCode,
        versionName,
        url: `https://github.com/${github.owner}/${github.repo}/releases/download/${tag}/${apkName}`,
        size: apk.length,
        md5: createHash('md5').update(apk).digest('hex'),
        mandatory: args.mandatory,
        notes,
        publishedAt: new Date().toISOString(),
    };

    const latestPath = join(outDir, 'latest.json');
    writeFileSync(latestPath, JSON.stringify(latest, null, 2) + '\n');

    console.log(`  ${apkName} · ${(apk.length / 1024 / 1024).toFixed(1)} MB · md5 ${latest.md5}`);
    console.log(`  arquivos em ${outDir}`);

    if (args.dryRun) {
        console.log('\n✓ Dry run: nada foi publicado.');
        return;
    }

    if (!hasGh()) {
        console.log(
            '\n! GitHub CLI (gh) não encontrado. Publique à mão:\n' +
            `  1. Abra https://github.com/${github.owner}/${github.repo}/releases/new\n` +
            `  2. Tag: ${tag}\n` +
            `  3. Anexe ${apkName} e latest.json (de ${outDir})\n` +
            '  4. Marque "Set as the latest release" e publique.\n' +
            '  Ou instale o gh (sudo dnf install gh; gh auth login) e rode de novo.'
        );
        return;
    }

    console.log(`→ Criando Release ${tag} no GitHub…`);
    const ghArgs = [
        'release', 'create', tag, apkPath, latestPath,
        '--repo', `${github.owner}/${github.repo}`,
        '--title', `${tag}`,
        '--notes', notes || `Versão ${versionName}`,
    ];

    if (args.draft) ghArgs.push('--draft');
    else ghArgs.push('--latest');

    const result = spawnSync('gh', ghArgs, { cwd: ROOT, stdio: 'inherit' });

    if (result.status !== 0) {
        fail('gh release create falhou.');
    }

    console.log(
        args.draft
            ? '\n✓ Rascunho criado. Publique no GitHub quando quiser liberar.'
            : '\n✓ Publicado. Os celulares verão a atualização na próxima abertura do app.'
    );
}

main();
