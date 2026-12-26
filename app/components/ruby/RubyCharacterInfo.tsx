import { CheckboxInput, Stack, Text } from '@astryxdesign/core';
import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getRequestHeaders } from '../../lib/request-context';

type Preference = { count?: number; global: boolean; enabled: boolean };

async function preferences(avatar_url?: string, enabled?: boolean, signal?: AbortSignal): Promise<Preference> {
    const response = await fetch('/api/chats/ruby/preferences', {
        method: 'POST', signal, headers: getRequestHeaders(), body: JSON.stringify({ avatar_url, enabled }),
    });
    if (!response.ok) throw new Error('无法更新剧情分析设置');
    return response.json();
}

export function RubySwitch({ avatar }: { avatar?: string }) {
    const client = useQueryClient();
    const queryKey = ['ruby-preferences', avatar];
    const { data, isError } = useQuery({
        queryKey,
        queryFn: ({ signal }) => preferences(avatar, undefined, signal),
        staleTime: 0,
        retry: 1,
        refetchOnReconnect: true,
    });
    const change = useMutation({
        mutationFn: (enabled: boolean) => preferences(avatar, enabled),
        onMutate: async () => {
            await client.cancelQueries({ queryKey });
        },
        onSuccess(result) {
            client.setQueryData(queryKey, result);
            void client.invalidateQueries({ queryKey: ['ruby-preferences'] });
            void client.invalidateQueries({ queryKey: ['ruby'] });
        },
    });
    const { reset: resetChange } = change;
    useEffect(() => {
        resetChange();
    }, [avatar, resetChange]);
    if (isError) return <Text as="span" role="alert">无法读取剧情分析设置</Text>;
    if (!data || (avatar && !data.count)) return null;
    const label = avatar ? '剧情分析（Ruby）' : '允许剧情分析（Ruby）';
    return <Stack gap={1}>
        <Stack direction="horizontal" align="center" gap={1}>
            <CheckboxInput label={label} value={data.enabled} isDisabled={change.isPending || Boolean(avatar && !data.global && !data.enabled)} onChange={checked => change.mutate(checked)} />
            {avatar && <Text as="span"> · {data.count} 个方案</Text>}
        </Stack>
        <Text as="span">{avatar && !data.global ? '请先在设置 → 服务中允许剧情分析' : avatar ? '启用后会额外调用后台模型' : '各角色需在角色详情中单独启用'}</Text>
        {change.isError && <Text as="span" role="alert">{change.error.message}</Text>}
    </Stack>;
}
