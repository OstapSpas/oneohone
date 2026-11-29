import { Text, View } from "react-native";

import { Button } from "@/components/Button";
import { FadeInUp } from "@/components/FadeInUp";
import { Icon, type IconColor, type IconName } from "@/components/Icon";
import type { TextKey } from "@/i18n/translate";
import { useT } from "@/i18n/useT";

interface Topic {
  title: TextKey;
  subtitle: TextKey;
  question: TextKey;
  icon: IconName;
  iconColor: IconColor;
  boxClass: string;
}

const TOPICS: Topic[] = [
  {
    title: "topicPlace",
    subtitle: "topicPlaceHint",
    question: "topicPlaceQuestion",
    icon: "pin",
    iconColor: "blue",
    boxClass: "bg-blue-soft",
  },
  {
    title: "topicFlight",
    subtitle: "topicFlightHint",
    question: "topicFlightQuestion",
    icon: "plane",
    iconColor: "sand",
    boxClass: "bg-sand-soft",
  },
  {
    title: "topicRules",
    subtitle: "topicRulesHint",
    question: "topicRulesQuestion",
    icon: "briefcase",
    iconColor: "green-dark",
    boxClass: "bg-green-soft",
  },
  {
    title: "topicRights",
    subtitle: "topicRightsHint",
    question: "topicRightsQuestion",
    icon: "shieldAlert",
    iconColor: "peach",
    boxClass: "bg-peach-soft",
  },
];

interface TopicCardProps {
  topic: Topic;
  onPress: () => void;
}

function TopicCard({ topic, onPress }: TopicCardProps) {
  const t = useT();
  return (
    <Button variant="white" width="flex" radius={22} oneLayer onPress={onPress} accessibilityLabel={t(topic.title)}>
      <View className="gap-2.5 p-3.5">
        <View className={`h-[42px] w-[42px] items-center justify-center rounded-[14px] ${topic.boxClass}`}>
          <Icon name={topic.icon} color={topic.iconColor} size={22} />
        </View>
        <View>
          <Text className="font-inter-bold text-[16px] text-ink">{t(topic.title)}</Text>
          <Text className="mt-0.5 font-inter text-[12.5px] text-muted">{t(topic.subtitle)}</Text>
        </View>
      </View>
    </Button>
  );
}

interface QuickQuestionsProps {
  onAsk: (question: string) => void;
}

export function QuickQuestions({ onAsk }: QuickQuestionsProps) {
  const t = useT();
  const rows = [TOPICS.slice(0, 2), TOPICS.slice(2, 4)];
  return (
    <View className="gap-1">
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} className="flex-row gap-3">
          {row.map((topic, index) => (
            <FadeInUp key={topic.title} index={3 + rowIndex * 2 + index} className="flex-1">
              <TopicCard topic={topic} onPress={() => onAsk(t(topic.question))} />
            </FadeInUp>
          ))}
        </View>
      ))}
    </View>
  );
}
