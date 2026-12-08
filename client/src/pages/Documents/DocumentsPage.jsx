import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAppStrings } from '../../locales/appStrings';
import { resolveApiErrorMessage } from '../../utils/resolveApiErrorMessage';
import OrganizationDocumentsWorkspacePanel from '../../features/orgDocuments/OrganizationDocumentsWorkspacePanel';
import { flattenChannelsFromStructure } from '../../features/orgDocuments/orgDocumentUtils';
import { useLibraryDocuments } from '../../features/orgDocuments/useLibraryDocuments';
import { useOrganizationDocumentsOverview } from '../../hooks/queries/useOrganizationDocumentsOverview';

function DocumentsPage({
  spaceOrganizationId = '',
  departmentId = '',
  teamId = '',
} = {}) {
  const { t } = useAppStrings();
  const [searchParams] = useSearchParams();
  const organizationId = String(
    spaceOrganizationId ||
      searchParams.get('organizationId') ||
      searchParams.get('orgId') ||
      ''
  ).trim();
  const deptId = String(departmentId || '').trim();
  const tid = String(teamId || '').trim();
  const scopedToUnit = Boolean(deptId);

  const libraryQuery = useLibraryDocuments({
    organizationId,
    enabled: !scopedToUnit,
  });
  const overviewQuery = useOrganizationDocumentsOverview(organizationId, {
    departmentId: deptId,
    teamId: tid,
    enabled: scopedToUnit,
  });
  const activeQuery = scopedToUnit ? overviewQuery : libraryQuery;
  const documentsError = activeQuery.isError
    ? resolveApiErrorMessage(activeQuery.error, { t, fallback: t('documents.loadFail') })
    : '';

  const channels = useMemo(
    () => flattenChannelsFromStructure(overviewQuery.overview?.branches),
    [overviewQuery.overview]
  );
  const departmentChannelIds = useMemo(() => {
    if (!deptId || tid) return null;
    return channels
      .filter((ch) => ch.departmentId === deptId && !ch.teamId)
      .map((ch) => ch.id);
  }, [channels, deptId, tid]);
  const teamChannelIds = useMemo(() => {
    if (!tid) return null;
    return channels.filter((ch) => ch.teamId === tid).map((ch) => ch.id);
  }, [channels, tid]);

  return (
    <div className="h-full min-h-0">
      <OrganizationDocumentsWorkspacePanel
        files={activeQuery.files || []}
        loading={activeQuery.isLoading}
        error={documentsError}
        onReload={() => activeQuery.reload()}
        organizationId={organizationId}
        departmentId={deptId}
        teamId={tid}
        departmentChannelIds={departmentChannelIds}
        teamChannelIds={teamChannelIds}
      />
    </div>
  );
}

export default DocumentsPage;
