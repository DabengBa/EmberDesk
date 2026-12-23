export async function promptForWorldInfoName({ getFreeWorldName, showLocalDialog, t, worldName = null, createLabel, title }: Record<string, any>) {
    const tempName = getFreeWorldName(worldName);
    const result = await showLocalDialog({
        scope: 'world-info',
        title,
        fields: [{ name: 'name', type: 'text', label: t`Enter a name for the new file:`, value: tempName }],
        actions: [{ id: 'create', label: createLabel, variant: 'primary' }, { id: 'cancel', label: t`Cancel` }],
        initialFocus: 'name',
    });
    return result?.action === 'create' ? result.values.name : null;
}
