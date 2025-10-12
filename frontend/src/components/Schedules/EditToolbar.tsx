import {Badge, Button, Flex, HStack, Separator, Text} from '@chakra-ui/react'
import {
    FiCopy,
    FiCheck,
    FiX,
    FiSave,
    FiTrash2,
    FiClipboard,
    FiAlertCircle,
    FiCheckCircle,
} from 'react-icons/fi'
import type {ShiftType} from '@/client'

interface EditToolbarProps {
    selectedCount: number
    changedCount: number
    hasClipboard: boolean
    hasChanges: boolean
    isSaving: boolean
    isValidating: boolean
    onCopy: () => void
    onPaste: () => void
    onChangeShiftType: (type: ShiftType) => void
    onDelete: () => void
    onValidate: () => void
    onSave: () => void
    onCancel: () => void
}

const shiftTypeButtons: Array<{type: ShiftType; label: string; colorScheme: string}> = [
    {type: 'D', label: 'D (주간)', colorScheme: 'blue'},
    {type: 'E', label: 'E (오후)', colorScheme: 'orange'},
    {type: 'N', label: 'N (밤)', colorScheme: 'purple'},
    {type: 'O', label: 'O (휴무)', colorScheme: 'gray'},
]

export function EditToolbar({
    selectedCount,
    changedCount,
    hasClipboard,
    hasChanges,
    isSaving,
    isValidating,
    onCopy,
    onPaste,
    onChangeShiftType,
    onDelete,
    onValidate,
    onSave,
    onCancel,
}: EditToolbarProps) {
    return (
        <Flex
            bg="blue.50"
            p={3}
            borderRadius="md"
            gap={4}
            alignItems="center"
            justifyContent="space-between"
            flexWrap="wrap"
        >
            {/* 왼쪽: 상태 표시 */}
            <HStack gap={3}>
                <HStack gap={1}>
                    <FiCheck size={16} color="gray" />
                    <Text fontSize="sm" fontWeight="medium">
                        선택: <Badge colorScheme="blue">{selectedCount}</Badge>
                    </Text>
                </HStack>
                {changedCount > 0 && (
                    <HStack gap={1}>
                        <FiAlertCircle size={16} color="orange" />
                        <Text fontSize="sm" fontWeight="medium">
                            변경: <Badge colorScheme="yellow">{changedCount}</Badge>
                        </Text>
                    </HStack>
                )}
            </HStack>

            {/* 중앙: 편집 도구 */}
            <HStack gap={2} flexWrap="wrap">
                {/* 복사/붙여넣기 */}
                <Button
                    size="sm"
                    variant="outline"
                    onClick={onCopy}
                    disabled={selectedCount === 0}
                    title="Ctrl+C"
                >
                    <FiCopy />
                    복사
                </Button>
                <Button
                    size="sm"
                    variant="outline"
                    onClick={onPaste}
                    disabled={!hasClipboard || selectedCount !== 1}
                    title="Ctrl+V"
                >
                    <FiClipboard />
                    붙여넣기
                </Button>

                <Separator orientation="vertical" h="24px" />

                {/* 근무 타입 변경 */}
                {shiftTypeButtons.map(({type, label, colorScheme}) => (
                    <Button
                        key={type}
                        size="sm"
                        colorScheme={colorScheme}
                        variant="outline"
                        onClick={() => onChangeShiftType(type)}
                        disabled={selectedCount === 0}
                    >
                        {label}
                    </Button>
                ))}

                <Separator orientation="vertical" h="24px" />

                {/* 삭제 */}
                <Button
                    size="sm"
                    colorScheme="red"
                    variant="outline"
                    onClick={onDelete}
                    disabled={selectedCount === 0}
                    title="Delete"
                >
                    <FiTrash2 />
                    삭제
                </Button>
            </HStack>

            {/* 오른쪽: 검증/저장/취소 */}
            <HStack gap={2}>
                <Button
                    size="sm"
                    colorScheme="purple"
                    variant="outline"
                    onClick={onValidate}
                    loading={isValidating}
                    disabled={isSaving}
                >
                    <FiCheckCircle />
                    검증
                </Button>
                <Button
                    size="sm"
                    variant="outline"
                    onClick={onCancel}
                    disabled={isSaving || isValidating}
                >
                    <FiX />
                    취소
                </Button>
                <Button
                    size="sm"
                    colorScheme={hasChanges ? 'green' : 'gray'}
                    onClick={onSave}
                    disabled={!hasChanges || isSaving || isValidating}
                    loading={isSaving}
                >
                    <FiSave />
                    저장 {hasChanges && `(${changedCount})`}
                </Button>
            </HStack>
        </Flex>
    )
}
