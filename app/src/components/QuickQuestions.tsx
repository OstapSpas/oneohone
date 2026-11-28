import { Pressable, Text, View } from "react-native";

const QUESTIONS = [
  "Where is the pharmacy?",
  "How much liquid can I take?",
  "Where is left luggage?",
  "Where is the toilet?",
];

interface QuickQuestionsProps {
  onAsk: (question: string) => void;
}

export function QuickQuestions({ onAsk }: QuickQuestionsProps) {
  return (
    <View className="flex-row flex-wrap gap-3">
      {QUESTIONS.map((question) => (
        <Pressable
          key={question}
          onPress={() => onAsk(question)}
          className="rounded-full border border-line bg-card px-4 py-2.5 active:bg-bg"
        >
          <Text className="text-base text-ink">{question}</Text>
        </Pressable>
      ))}
    </View>
  );
}
