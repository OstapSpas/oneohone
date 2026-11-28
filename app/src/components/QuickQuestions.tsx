import { Text, View } from "react-native";

import { Button } from "@/components/Button";
import { FadeInUp } from "@/components/FadeInUp";
import { Icon, type IconColor, type IconName } from "@/components/Icon";

interface Topic {
  title: string;
  subtitle: string;
  question: string;
  icon: IconName;
  iconColor: IconColor;
  boxClass: string;
}

const TOPICS: Topic[] = [
  {
    title: "Find a place",
    subtitle: "Food, pharmacy, toilets, route",
    question: "Is there a pharmacy at the airport and when is it open?",
    icon: "pin",
    iconColor: "blue",
    boxClass: "bg-blue-soft",
  },
  {
    title: "My flight",
    subtitle: "Status, gate, boarding",
    question: "Where is my gate and when does boarding start?",
    icon: "plane",
    iconColor: "sand",
    boxClass: "bg-sand-soft",
  },
  {
    title: "Airport rules",
    subtitle: "Liquids, luggage, security",
    question: "How much liquid can I take through security?",
    icon: "briefcase",
    iconColor: "green-dark",
    boxClass: "bg-green-soft",
  },
  {
    title: "Delays & rights",
    subtitle: "Cancelled, help, refunds",
    question: "What are my rights if my flight is delayed or cancelled?",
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
  return (
    <Button variant="white" width="flex" radius={22} oneLayer onPress={onPress} accessibilityLabel={topic.title}>
      <View className="gap-2.5 p-3.5">
        <View className={`h-[42px] w-[42px] items-center justify-center rounded-[14px] ${topic.boxClass}`}>
          <Icon name={topic.icon} color={topic.iconColor} size={22} />
        </View>
        <View>
          <Text className="font-inter-bold text-[16px] text-ink">{topic.title}</Text>
          <Text className="mt-0.5 font-inter text-[12.5px] text-muted">{topic.subtitle}</Text>
        </View>
      </View>
    </Button>
  );
}

interface QuickQuestionsProps {
  onAsk: (question: string) => void;
}

export function QuickQuestions({ onAsk }: QuickQuestionsProps) {
  const rows = [TOPICS.slice(0, 2), TOPICS.slice(2, 4)];
  return (
    <View className="gap-1">
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} className="flex-row gap-3">
          {row.map((topic, index) => (
            <FadeInUp key={topic.title} index={3 + rowIndex * 2 + index} className="flex-1">
              <TopicCard topic={topic} onPress={() => onAsk(topic.question)} />
            </FadeInUp>
          ))}
        </View>
      ))}
    </View>
  );
}
