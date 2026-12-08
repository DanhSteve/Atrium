import DocumentsPage from '../../pages/Documents/DocumentsPage';
import { useSpace, SPACE_KIND } from '../../context/SpaceContext';
import ProjectFilesFallback from './ProjectFilesFallback';
import { useSyncCompanyModuleSearch } from './useSyncCompanyModuleSearch';

/** Shared documents module — drive page scoped by company dept/team, or project files. */
export default function SpaceDocumentsModule() {
  const space = useSpace();
  const organizationId = space?.organizationId || '';
  const projectId = space?.kind === SPACE_KIND.PROJECT ? space?.projectId || '' : '';
  const isCompany = space?.kind === SPACE_KIND.COMPANY;
  const departmentId = isCompany ? String(space?.departmentId || '').trim() : '';
  const teamId = isCompany ? String(space?.teamId || '').trim() : '';

  useSyncCompanyModuleSearch('documents');

  if (projectId) {
    return <ProjectFilesFallback projectId={projectId} organizationId={organizationId} />;
  }

  return (
    <DocumentsPage
      spaceOrganizationId={organizationId}
      departmentId={departmentId}
      teamId={teamId}
    />
  );
}
