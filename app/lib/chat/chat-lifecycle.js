export function updateChatMetadata(chatMetadata, newValues, reset, getMetadataSession, metadataSessions) {
    const session = reset ? null : getMetadataSession(chatMetadata);
    const nextMetadata = reset ? { ...newValues } : { ...chatMetadata, ...newValues };
    if (session) metadataSessions.set(nextMetadata, session);
    return nextMetadata;
}

export async function saveMetadata(saveChatConditional) {
    return await saveChatConditional();
}
