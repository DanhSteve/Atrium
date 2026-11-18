import { FIGMA_DASH_TWO_COL } from './figmaDashboardClasses';
import DashboardRecentMessages from './DashboardRecentMessages';
import DashboardUpcomingMeetings from './DashboardUpcomingMeetings';

export default function DashboardBottomRow({
  messages,
  meetings,
  meetingsEmptyLabel,
  onMessagesViewAll,
  onMessageClick,
  onCalendarClick,
  onMeetingClick,
  onCreateRoom,
}) {
  return (
    <div className={FIGMA_DASH_TWO_COL}>
      <DashboardRecentMessages
        messages={messages}
        onViewAll={onMessagesViewAll}
        onMessageClick={onMessageClick}
      />
      <DashboardUpcomingMeetings
        meetings={meetings}
        emptyLabel={meetingsEmptyLabel}
        onViewCalendar={onCalendarClick}
        onMeetingClick={onMeetingClick}
        onCreateRoom={onCreateRoom}
      />
    </div>
  );
}
