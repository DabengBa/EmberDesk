const characterImportExtensions = new Set(['charx', 'byaf']);

const characterImportMimeTypes = [
    'application/json',
    'image/png',
    'application/yaml',
    'application/x-yaml',
    'text/yaml',
    'text/x-yaml',
];

const characterImportFormats = ['json', 'png', 'yaml', 'yml', 'charx', 'byaf'];

function isImportableCharacterFile(file: File): boolean {
    const extension = (file.name.split('.').pop() ?? '').toLowerCase();
    return characterImportMimeTypes.some(type => file.type.startsWith(type)) || characterImportExtensions.has(extension);
}

function getCharacterImportFormat(name: unknown): string | null {
    const match = String(name).match(/\.(\w+)$/);
    if (!match) return null;
    const format = match[1].toLowerCase();
    return characterImportFormats.includes(format) ? format : null;
}

function buildCharacterImportFormData(ports: Record<string, any>, file: File, format: string, preserveFileName?: string) {
    const formatInput = ports.getDocument().getElementById('character_import_file_type') as HTMLInputElement | null;
    if (formatInput) formatInput.value = format;
    const formData = ports.createFormData();
    formData.append('avatar', file);
    formData.append('file_type', format);
    formData.append('user_name', ports.getName1());
    if (preserveFileName) formData.append('preserved_name', preserveFileName);
    return formData;
}

async function requestCharacterImport(ports: Record<string, any>, formData: FormData) {
    const result = await ports.fetch('/api/characters/import', {
        method: 'POST',
        body: formData,
        headers: ports.getRequestHeaders({ omitContentType: true }),
        cache: 'no-cache',
    });

    if (!result.ok) {
        throw new Error(`Failed to import character: ${result.statusText}`);
    }

    const data = await result.json();
    if (data.error) {
        throw new Error(`Server returned an error: ${data.error}`);
    }
    return data;
}

function reportAuxiliaryMedia(ports: Record<string, any>, data: Record<string, any>) {
    const auxiliaryMedia = data.report?.auxiliaryMedia;
    if (auxiliaryMedia?.unconfirmed) {
        ports.toastr.warning(ports.t`The CharX auxiliary media import could not be confirmed.`, ports.t`Character import`);
    } else if (auxiliaryMedia?.skipped || auxiliaryMedia?.failed) {
        ports.toastr.warning(ports.t`CharX auxiliary media: ${auxiliaryMedia.imported} imported, ${auxiliaryMedia.skipped} skipped, ${auxiliaryMedia.failed} failed.`, ports.t`Character import`);
    }
}

function reportByafFailures(ports: Record<string, any>, data: Record<string, any>) {
    if (data.report?.scenarios?.conflicts > 0) {
        ports.toastr.warning(ports.t`BYAF: ${data.report.scenarios.conflicts} chat scenario(s) skipped due to a conflict. Existing chats were kept.`, ports.t`Character import`);
    }
    const failedScenarios = data.report?.scenarios?.failed;
    if (Array.isArray(failedScenarios) && failedScenarios.length) {
        const details = failedScenarios.map(({ name, reason }: { name: string; reason: string }) => reason === 'conflict'
            ? ports.t`${name}: a chat with that name already exists`
            : ports.t`${name}: could not be saved`).join('; ');
        ports.toastr.warning(ports.t`BYAF chat scenarios skipped: ${details}`, ports.t`Character import`, { escapeHtml: true });
    }
    const failedBackgrounds = data.report?.backgrounds?.failed;
    if (Array.isArray(failedBackgrounds) && failedBackgrounds.length) {
        const details = failedBackgrounds.map(({ name }: { name: string }) => ports.t`${name}: could not be saved`).join('; ');
        ports.toastr.warning(ports.t`BYAF backgrounds skipped: ${details}`, ports.t`Character import`, { escapeHtml: true });
    }
}

function reportImportResultStatus(ports: Record<string, any>, data: Record<string, any>, replaced: boolean, replacementIgnored: boolean) {
    if (replaced) {
        ports.toastr.success(ports.t`Character Replaced: ${String(data.file_name).replace('.png', '')}`);
    } else {
        ports.toastr.success(ports.t`Character Created: ${String(data.file_name).replace('.png', '')}`);
    }
    if (replacementIgnored) {
        ports.toastr.warning(ports.t`The replacement target was not found. A new character was created.`, ports.t`Character import`);
    }
}

async function applyImportSideEffects(ports: Record<string, any>, { data, avatarFileName, exists, preserveFileName }: { data: Record<string, any>; avatarFileName: string; exists: unknown; preserveFileName?: string }) {
    const replacementIgnored = Boolean(data.report?.ignored?.includes('replacement-target-not-found'));
    const replaced = !replacementIgnored && Boolean(exists || preserveFileName === avatarFileName);

    if (replaced && ports.getThisChid() !== undefined) {
        await ports.fetch(ports.getThumbnailUrl('avatar', avatarFileName), { cache: 'reload' });
    }

    ports.resetCharacterSearch?.();
    const searchInput = ports.getDocument().getElementById(['character', 'search', 'bar'].join('_')) as HTMLInputElement | null;
    if (searchInput && searchInput.value !== '') {
        searchInput.value = '';
        searchInput.dispatchEvent(ports.createInputEvent());
    }

    reportImportResultStatus(ports, data, replaced, replacementIgnored);
}

async function reportCharacterImportResult(ports: Record<string, any>, tagOperations: Record<string, any>, { data, avatarFileName, exists, preserveFileName, importTags }: { data: Record<string, any>; avatarFileName: string; exists: unknown; preserveFileName?: string; importTags?: boolean }) {
    await applyImportSideEffects(ports, { data, avatarFileName, exists, preserveFileName });
    reportAuxiliaryMedia(ports, data);
    reportByafFailures(ports, data);

    if (importTags) {
        await tagOperations.importCharactersTags([avatarFileName]);
        tagOperations.selectImportedChar(data.file_name);
    }
}

export function createCharacterImportRequestOperations(ports: Record<string, any>, tagOperations: Record<string, any>) {
    return {
        isImportableCharacterFile,
        getCharacterImportFormat,
        buildCharacterImportFormData: (file: File, format: string, preserveFileName?: string) => buildCharacterImportFormData(ports, file, format, preserveFileName),
        requestCharacterImport: (formData: FormData) => requestCharacterImport(ports, formData),
        reportCharacterImportResult: (args: { data: Record<string, any>; avatarFileName: string; exists: unknown; preserveFileName?: string; importTags?: boolean }) => reportCharacterImportResult(ports, tagOperations, args),
    };
}
