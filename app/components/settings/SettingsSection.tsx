import { Heading, Stack, Text } from '@astryxdesign/core';
import type { ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { settingsStyles } from '@/styles/settings-surface.styles';

type SettingsSectionProps = {
    id?: string;
    title: string;
    status?: ReactNode;
    description?: string;
    children: ReactNode;
};

export function SettingsSection({ id, title, status, description, children }: SettingsSectionProps) {
    return (
        <section id={id} {...stylex.props(settingsStyles.section)}>
            <Stack as="header" xstyle={settingsStyles.sectionHeader}>
                <Stack direction="horizontal" xstyle={settingsStyles.headingRow}>
                    <Heading level={2} tabIndex={id ? -1 : undefined} {...stylex.props(settingsStyles.sectionTitle)}>{title}</Heading>
                    {status}
                </Stack>
                {description && <Text as="p" xstyle={[settingsStyles.mutedText, settingsStyles.sectionDescription]}>{description}</Text>}
            </Stack>
            <Stack xstyle={settingsStyles.grid}>{children}</Stack>
        </section>
    );
}
