import {Badge, Box, Table, Text} from '@chakra-ui/react'
import type {ShiftType} from '@/client'

interface EditableCellProps {
    shiftType: ShiftType | null
    isSelected: boolean
    isChanged: boolean
    hasShiftRequest: boolean
    requestedShiftType?: ShiftType
    isWeekend: boolean
    isPreviousMonth: boolean
    onClick: (event: React.MouseEvent) => void
}

const shiftLabels: Record<ShiftType, string> = {
    D: 'D',
    E: 'E',
    N: 'N',
    O: 'O',
}

const shiftColors: Record<ShiftType, string> = {
    D: 'blue',
    E: 'orange',
    N: 'purple',
    O: 'gray',
}

export function EditableCell({
    shiftType,
    isSelected,
    isChanged,
    hasShiftRequest,
    requestedShiftType,
    isWeekend,
    isPreviousMonth,
    onClick,
}: EditableCellProps) {
    // 배경색 결정
    let bgColor = 'white'
    if (isPreviousMonth) {
        bgColor = isWeekend ? 'red.100' : 'gray.50'
    } else if (isSelected) {
        bgColor = 'blue.100'
    } else if (isWeekend) {
        bgColor = 'red.50'
    }

    return (
        <Table.Cell
            textAlign="center"
            bg={bgColor}
            py={3}
            position="relative"
            cursor={isPreviousMonth ? 'not-allowed' : 'pointer'}
            onClick={isPreviousMonth ? undefined : onClick}
            opacity={isPreviousMonth ? 0.8 : 1}
            borderStyle={isPreviousMonth ? 'dashed' : 'solid'}
            borderWidth={isChanged ? '2px' : '1px'}
            borderColor={isChanged ? 'yellow.400' : 'gray.200'}
            transition="all 0.2s"
            _hover={
                isPreviousMonth
                    ? {}
                    : {
                          bg: isSelected ? 'blue.200' : isWeekend ? 'red.100' : 'gray.50',
                      }
            }
        >
            {shiftType ? (
                <Badge
                    colorScheme={shiftColors[shiftType]}
                    fontSize="xs"
                    px={2}
                    py={1}
                    fontWeight="bold"
                    bg={
                        shiftType === 'D'
                            ? 'blue.100'
                            : shiftType === 'E'
                              ? 'orange.100'
                              : shiftType === 'N'
                                ? 'purple.100'
                                : 'gray.100'
                    }
                    color={
                        shiftType === 'D'
                            ? 'blue.800'
                            : shiftType === 'E'
                              ? 'orange.800'
                              : shiftType === 'N'
                                ? 'purple.800'
                                : 'gray.600'
                    }
                    borderWidth="1px"
                    borderColor={
                        shiftType === 'D'
                            ? 'blue.300'
                            : shiftType === 'E'
                              ? 'orange.300'
                              : shiftType === 'N'
                                ? 'purple.300'
                                : 'gray.300'
                    }
                    variant={isPreviousMonth ? 'outline' : 'solid'}
                    opacity={isPreviousMonth ? 0.8 : 1}
                >
                    {shiftLabels[shiftType]}
                </Badge>
            ) : hasShiftRequest && requestedShiftType ? (
                <Badge
                    colorScheme="yellow"
                    fontSize="xs"
                    px={2}
                    py={1}
                    variant="outline"
                >
                    {shiftLabels[requestedShiftType]}
                </Badge>
            ) : (
                <Text fontSize="xs" color="gray.300">
                    -
                </Text>
            )}

            {/* 희망 근무 표시 */}
            {hasShiftRequest && requestedShiftType && (
                <Box
                    position="absolute"
                    top="2px"
                    right="2px"
                    fontSize="9px"
                    fontWeight="bold"
                    color="orange.600"
                    bg="orange.100"
                    px={1}
                    borderRadius="2px"
                    lineHeight="1"
                >
                    {shiftLabels[requestedShiftType]}
                </Box>
            )}

            {/* 변경 표시 인디케이터 */}
            {isChanged && !isPreviousMonth && (
                <Box
                    position="absolute"
                    top="1px"
                    left="1px"
                    w="6px"
                    h="6px"
                    bg="yellow.400"
                    borderRadius="full"
                />
            )}
        </Table.Cell>
    )
}
