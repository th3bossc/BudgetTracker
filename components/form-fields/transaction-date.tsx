import { useState } from "react";
import { Platform } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Button } from "react-native-paper";
import { DatePickerModal } from "react-native-paper-dates";

export default function TransactionDate({
    date,
    onChange,
}: {
    date: Date;
    onChange: (date: Date) => void;
}) {
    const [visible, setVisible] = useState(false);
    const accept = (value?: Date) => {
        setVisible(false);
        if (value) onChange(value);
    };
    return (
        <>
            <Button
                mode="outlined"
                icon="calendar"
                accessibilityLabel={"Choose date, " + date.toDateString()}
                onPress={() => setVisible(true)}
            >
                {date.toLocaleDateString("en-IN", { dateStyle: "medium" })}
            </Button>
            {visible &&
                (Platform.OS === "web" ? (
                    <DatePickerModal
                        locale="en"
                        mode="single"
                        visible
                        date={date}
                        onDismiss={() => setVisible(false)}
                        onConfirm={(result) => accept(result.date)}
                    />
                ) : (
                    <DateTimePicker
                        value={date}
                        mode="date"
                        display={Platform.OS === "ios" ? "inline" : "default"}
                        onChange={(_, value) => accept(value)}
                    />
                ))}
        </>
    );
}
