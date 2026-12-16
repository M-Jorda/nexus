import { useEffect } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTheme } from '../src/theme/useTheme';
import { L } from '../src/i18n';
import { formatDate } from '../src/i18n/format';
import { listFeedback, markFeedbackRead, type FeedbackTicket } from '../src/api/feedback.api';
import { apiErrorCode } from '../src/api/client';

// Mel, 2026-11-05 — « où se trouvent ces tickets ? »: the « Bug et retour »
// tickets, newest first, for the owner's account (the server refuses the
// others). Opening the list marks them read; « Nouveau » shows what wasn't.
export default function FeedbackReceivedScreen() {
  const theme = useTheme();
  const texts = L().socle.feedback;
  const tickets = useQuery({ queryKey: ['feedback', 'received'], queryFn: listFeedback, staleTime: 0 });
  const hasUnread = tickets.data?.some((ticket) => !ticket.readAt) ?? false;

  useEffect(() => {
    if (hasUnread) void markFeedbackRead().catch(() => undefined);
  }, [hasUnread]);

  if (tickets.isPending) {
    return (
      <View style={[styles.center, { backgroundColor: theme.colors.surfaceBase }]}>
        <ActivityIndicator color={theme.colors.accent} />
      </View>
    );
  }
  if (tickets.isError) {
    const code = apiErrorCode(tickets.error);
    return (
      <View style={[styles.center, { backgroundColor: theme.colors.surfaceBase }]}>
        <Text style={[styles.note, { color: theme.colors.inkSecondary }]}>
          {code === 'NOT_OWNER' ? texts.received.notOwner : texts.received.unreachable}
        </Text>
      </View>
    );
  }

  return (
    <FlatList
      style={{ backgroundColor: theme.colors.surfaceBase }}
      contentContainerStyle={styles.list}
      data={tickets.data}
      keyExtractor={(ticket) => ticket.id}
      refreshing={tickets.isRefetching}
      onRefresh={() => void tickets.refetch()}
      ListEmptyComponent={
        <Text style={[styles.note, { color: theme.colors.inkSecondary }]}>{texts.received.empty}</Text>
      }
      renderItem={({ item }) => <Ticket ticket={item} />}
    />
  );
}

function Ticket({ ticket }: { ticket: FeedbackTicket }) {
  const theme = useTheme();
  const texts = L().socle.feedback;
  const who = ticket.firstName ?? ticket.email ?? texts.received.anonymous;
  const when = formatDate(ticket.createdAt, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surfaceRaised,
          borderColor: ticket.readAt ? theme.colors.borderHairline : theme.colors.accent,
          borderRadius: theme.rounded.md,
        },
      ]}
    >
      <View style={styles.head}>
        <Text style={[styles.kind, { color: theme.colors.inkPrimary }]}>{texts.kinds[ticket.kind]}</Text>
        {ticket.readAt ? null : (
          <Text style={[styles.badge, { color: theme.colors.accentText }]}>{texts.received.isNew}</Text>
        )}
      </View>
      <Text style={[styles.meta, { color: theme.colors.inkSecondary }]}>
        {who}
        {ticket.email && ticket.firstName ? ` · ${ticket.email}` : ''} · {when}
      </Text>
      <Text selectable style={[styles.message, { color: theme.colors.inkPrimary }]}>
        {ticket.message}
      </Text>
      {ticket.info ? (
        <Text selectable style={[styles.info, { color: theme.colors.inkSecondary }]}>
          {ticket.info}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  list: { padding: 16, gap: 12, paddingBottom: 48 },
  note: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
  card: { borderWidth: 1, padding: 14, gap: 6 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kind: { fontSize: 15, fontWeight: '700' },
  badge: { fontSize: 12, fontWeight: '700' },
  meta: { fontSize: 12 },
  message: { fontSize: 15, lineHeight: 21 },
  info: { fontSize: 12, lineHeight: 17 },
});
