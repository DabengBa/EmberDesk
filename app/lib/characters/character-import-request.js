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

function isImportableCharacterFile(file) {
    const extension = file.name.split('.').pop().toLowerCase();
    return characterImportMimeTypes.some(type => file.type.startsWith(type)) || characterImportExtensions.has(extension);
}

function getCharacterImportFormat(name) {
    const match = String(name).match(/\.(\w+)$/);
    if (!match) return null;
    const format = match[1].toLowerCase();
    return characterImportFormats.includes(format) ? format : null;
}

function buildCharacterImportFormData(ports, file, format, preserveFileName) {
    const formatInput = ports.getDocument().getElementById('character_import_file_type');
    if (formatInput) formatInput.value = format;
    const formData = ports.createFormData();
    formData.append('avatar', file);
    formData.append('file_type', format);
    formData.append('user_name', ports.getName1());
    if (preserveFileName) formData.append('preserved_name', preserveFileName);
    return formData;
}

async function requestCharacterImport(ports, formData) {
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

function reportAuxiliaryMedia(ports, data) {
    const auxiliaryMedia = data.report?.auxiliaryMedia;
    if (auxiliaryMedia?.unconfirmed) {
        ports.toastr.warning(ports.t`The CharX auxiliary media import could not be confirmed.`, ports.t`Character import`);
    } else if (auxiliaryMedia?.skipped || auxiliaryMedia?.failed) {
        ports.toastr.warning(ports.t`CharX auxiliary media: ${auxiliaryMedia.imported} imported, ${auxiliaryMedia.skipped} skipped, ${auxiliaryMedia.failed} failed.`, ports.t`Character import`);
    }
}

function reportByafFailures(ports, data) {
    if (data.report?.scenarios?.conflicts > 0) {
        ports.toastr.warning(ports.t`BYAF: ${data.report.scenarios.conflicts} chat scenario(s) skipped due to a conflict. Existing chats were kept.`, ports.t`Character import`);
    }
    const failedScenarios = data.report?.scenarios?.failed;
    if (Array.isArray(failedScenarios) && failedScenarios.length) {
        const details = failedScenarios.map(({ name, reason }) => reason === 'conflict'
            ? ports.t`${name}: a chat with that name already exists`
            : ports.t`${name}: could not be saved`).join('; ');
        ports.toastr.warning(ports.t`BYAF chat scenarios skipped: ${details}`, ports.t`Character import`, { escapeHtml: true });
    }
    const failedBackgrounds = data.report?.backgrounds?.failed;
    if (Array.isArray(failedBackgrounds) && failedBackgrounds.length) {
        const details = failedBackgrounds.map(({ name }) => ports.t`${name}: could not be saved`).join('; ');
        ports.toastr.warning(ports.t`BYAF backgrounds skipped: ${details}`, ports.t`Character import`, { escapeHtml: true });
    }
}

function reportImportResultStatus(ports, data, replaced, replacementIgnored) {
    if (replaced) {
        ports.toastr.success(ports.t`Character Replaced: ${String(data.file_name).replace('.png', '')}`);
    } else {
        ports.toastr.success(ports.t`Character Created: ${String(data.file_name).replace('.png', '')}`);
    }
    if (replacementIgnored) {
        ports.toastr.warning(ports.t`The replacement target was not found. A new character was created.`, ports.t`Character import`);
    }
}

async function applyImportSideEffects(ports, { data, avatarFileName, exists, preserveFileName }) {
    const replacementIgnored = data.report?.ignored?.includes('replacement-target-not-found');
    const replaced = !replacementIgnored && (exists || preserveFileName === avatarFileName);

    if (replaced && ports.getThisChid() !== undefined) {
        await ports.fetch(ports.getThumbnailUrl('avatar', avatarFileName), { cache: 'reload' });
    }

    ports.resetCharacterSearch?.();
    const searchInput = ports.getDocument().getElementById(['character', 'search', 'bar'].join('_'));
    if (searchInput && searchInput.value !== '') {
        searchInput.value = '';
        searchInput.dispatchEvent(ports.createInputEvent());
    }

    reportImportResultStatus(ports, data, replaced, replacementIgnored);
}

async function reportCharacterImportResult(ports, tagOperations, { data, avatarFileName, exists, preserveFileName, importTags }) {
    await applyImportSideEffects(ports, { data, avatarFileName, exists, preserveFileName });
    reportAuxiliaryMedia(ports, data);
    reportByafFailures(ports, data);

    if (importTags) {
        await tagOperations.importCharactersTags([avatarFileName]);
        tagOperations.selectImportedChar(data.file_name);
    }
}

export function createCharacterImportRequestOperations(ports, tagOperations) {
    return {
        isImportableCharacterFile,
        getCharacterImportFormat,
        buildCharacterImportFormData: (file, format, preserveFileName) => buildCharacterImportFormData(ports, file, format, preserveFileName),
        requestCharacterImport: formData => requestCharacterImport(ports, formData),
        reportCharacterImportResult: args => reportCharacterImportResult(ports, tagOperations, args),
    };
}
