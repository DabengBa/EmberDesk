export function updateChatMetadata<T extends Record<string, unknown>, S>(
    chatMetadata: T,
    newValues: Partial<T>,
    reset: boolean,
    getMetadataSession: (metadata: T) => S | null | undefined,
    metadataSessions: WeakMap<object, S>,
): T {
    const session = reset ? null : getMetadataSession(chatMetadata);
    const nextMetadata = (reset ? { ...newValues } : { ...chatMetadata, ...newValues }) as T;
    if (session) metadataSessions.set(nextMetadata, session);
    return nextMetadata;
}
