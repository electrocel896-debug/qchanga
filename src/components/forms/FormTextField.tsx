import { KeyboardTypeOptions } from "react-native";
import { Control, Controller, FieldValues, Path } from "react-hook-form";

import { Input } from "@/components/ui/Input";

type Props<T extends FieldValues> = {
  control: Control<T>;
  name: Path<T>;
  label: string;
  placeholder?: string;
  secureTextEntry?: boolean;
  multiline?: boolean;
  keyboardType?: KeyboardTypeOptions;
  inverse?: boolean;
  compact?: boolean;
  passwordVisible?: boolean;
  onTogglePasswordVisible?: () => void;
};

export const FormTextField = <T extends FieldValues>({
  control,
  name,
  label,
  placeholder,
  secureTextEntry,
  multiline,
  keyboardType,
  inverse,
  compact,
  passwordVisible,
  onTogglePasswordVisible,
}: Props<T>) => {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { onChange, value }, fieldState: { error } }) => (
        <Input
          label={label}
          value={String(value ?? "")}
          onChangeText={onChange}
          placeholder={placeholder}
          secureTextEntry={secureTextEntry}
          error={error?.message}
          multiline={multiline}
          keyboardType={keyboardType}
          inverse={inverse}
          compact={compact}
          passwordVisible={passwordVisible}
          onTogglePasswordVisible={onTogglePasswordVisible}
        />
      )}
    />
  );
};


