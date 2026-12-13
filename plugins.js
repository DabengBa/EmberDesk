// Plugin manager script.
// Usage:
// 1. node plugins.js update
// 2. node plugins.js install <plugin-git-url>
// More operations coming soon.
import { notice } from './src/runtime-log.ts';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { simpleGit as git, CheckRepoActions } from 'simple-git';
import { color } from './src/util.ts';

const __dirname = import.meta.dirname ?? path.dirname(fileURLToPath(import.meta.url));
process.chdir(__dirname);
const pluginsPath = './plugins';

const command = process.argv[2];

if (!command) {
    notice(
        'Usage: node plugins.js <command>',
        'Commands:',
        '  update - Update all installed plugins',
        '  install <plugin-git-url> - Install plugin from a Git URL',
    );
    process.exit(1);
}

if (command === 'update') {
    updatePlugins();
}

if (command === 'install') {
    const pluginName = process.argv[3];
    notice(`Installing a new plugin ${color.green(pluginName)}`);
    installPlugin(pluginName);
}

async function updatePlugins() {
    const directories = fs.readdirSync(pluginsPath)
        .filter(file => !file.startsWith('.'))
        .filter(file => fs.statSync(path.join(pluginsPath, file)).isDirectory());

    notice(`Updating plugins in ./plugins (${color.cyan(directories.length)} directories)`);
    let updated = 0;
    let skipped = 0;
    let failed = 0;

    for (const directory of directories) {
        try {
            notice(`Updating plugin ${color.green(directory)}...`);
            const pluginPath = path.join(pluginsPath, directory);
            const pluginRepo = git(pluginPath);

            const isRepo = await pluginRepo.checkIsRepo(CheckRepoActions.IS_REPO_ROOT);
            if (!isRepo) {
                skipped++;
                notice(`Directory ${color.yellow(directory)} is not a Git repository`);
                continue;
            }

            await pluginRepo.fetch();
            const commitHash = await pluginRepo.revparse(['HEAD']);
            const trackingBranch = await pluginRepo.revparse(['--abbrev-ref', '@{u}']);
            const log = await pluginRepo.log({
                from: commitHash,
                to: trackingBranch,
            });

            if (log.total === 0) {
                notice(`Plugin ${color.blue(directory)} is already up to date`);
                continue;
            }

            await pluginRepo.pull();
            const latestCommit = await pluginRepo.revparse(['HEAD']);
            updated++;
            notice(`Plugin ${color.green(directory)} updated to commit ${color.cyan(latestCommit)}`);
        } catch (error) {
            failed++;
            console.error(color.red(`Failed to update plugin ${directory}: ${error.message}`));
        }
    }

    const current = directories.length - updated - skipped - failed;
    notice(color.magenta(`Plugins: ${updated} updated, ${current} already current, ${skipped} skipped, ${failed} failed.`));
}

async function installPlugin(pluginName) {
    try {
        const pluginPath = path.join(pluginsPath, path.basename(pluginName, '.git'));

        if (fs.existsSync(pluginPath)) {
            return notice(color.yellow(`Directory already exists at ${pluginPath}`));
        }

        await git().clone(pluginName, pluginPath, ['--depth', '1']);
        notice(`Plugin ${color.green(pluginName)} installed to ${color.cyan(pluginPath)}`);
    } catch (error) {
        console.error(color.red(`Failed to install plugin ${pluginName}`), error);
    }
}
