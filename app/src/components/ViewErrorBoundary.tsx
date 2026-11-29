import { Component, type ErrorInfo, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { useT } from "@/i18n/useT";

function ErrorCard({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <View className="flex-row items-center gap-2.5 rounded-[18px] border border-line bg-card px-4 py-3">
      <Icon name="warning" color="orange" size={16} />
      <Text className="flex-1 font-inter-medium text-[14px] text-text2">{t("somethingWrong")}</Text>
      <Pressable onPress={onRetry} accessibilityRole="button" className="rounded-full bg-field px-3 py-1 active:bg-line">
        <Text className="font-inter-bold text-[13.5px] text-blue">{t("retry")}</Text>
      </Pressable>
    </View>
  );
}

interface ViewErrorBoundaryProps {
  children: ReactNode;
  resetKey?: string;
  onRetry?: () => void;
}

interface ViewErrorBoundaryState {
  failed: boolean;
  failedKey: string | undefined;
}

export class ViewErrorBoundary extends Component<ViewErrorBoundaryProps, ViewErrorBoundaryState> {
  state: ViewErrorBoundaryState = { failed: false, failedKey: undefined };

  static getDerivedStateFromError(): Partial<ViewErrorBoundaryState> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: ViewErrorBoundaryProps, state: ViewErrorBoundaryState): Partial<ViewErrorBoundaryState> | null {
    if (state.failed && state.failedKey !== undefined && props.resetKey !== state.failedKey) {
      return { failed: false, failedKey: undefined };
    }
    return null;
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    this.setState({ failedKey: this.props.resetKey });
    console.warn("Flight view failed", error, info.componentStack);
  }

  retry = () => {
    this.setState({ failed: false, failedKey: undefined });
    if (this.props.onRetry) {
      this.props.onRetry();
    }
  };

  render() {
    if (this.state.failed) {
      return <ErrorCard onRetry={this.retry} />;
    }
    return this.props.children;
  }
}
