import { Heading, Stack } from '@astryxdesign/core';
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
                <div {...stylex.props(settingsStyles.headingRow)}>
                    <Heading level={2} tabIndex={id ? -1 : undefined} {...stylex.props(settingsStyles.sectionTitle)}>{title}</Heading>
                    {status}
                </div>
                {description && <p {...stylex.props(settingsStyles.mutedText, settingsStyles.sectionDescription)}>{description}</p>}
            </Stack>
            <div {...stylex.props(settingsStyles.grid)}>{children}</div>
        </section>
    );
}
