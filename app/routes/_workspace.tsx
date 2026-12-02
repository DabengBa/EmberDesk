import { createFileRoute, Outlet } from '@tanstack/react-router';
import { WorkspaceHost } from '../components/workspace/WorkspaceHost';

export const Route = createFileRoute('/_workspace')({
    component: WorkspaceLayoutRoute,
});

function WorkspaceLayoutRoute() {
    return (
        <>
            <WorkspaceHost />
            <Outlet />
        </>
    );
}
