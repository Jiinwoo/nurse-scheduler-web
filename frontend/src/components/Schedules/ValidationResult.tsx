import {Badge, Box, Heading, HStack, Text, VStack} from '@chakra-ui/react'
import {Alert} from '@chakra-ui/react'
import {FiAlertCircle, FiCheckCircle, FiInfo} from 'react-icons/fi'
import type {ScheduleValidationResult} from '@/client'

interface ValidationResultProps {
    result: ScheduleValidationResult
}

export function ValidationResult({result}: ValidationResultProps) {
    const {is_valid, hard_constraints = [], soft_constraints = [], score} = result

    return (
        <VStack gap={4} align="stretch">
            {/* 검증 요약 */}
            <Box bg="white" p={4} borderRadius="md" boxShadow="sm">
                <HStack justify="space-between" mb={2}>
                    <Heading size="md">검증 결과</Heading>
                    <HStack gap={2}>
                        {score !== null && score !== undefined && (
                            <Badge colorScheme="purple" fontSize="md" px={3} py={1}>
                                점수: {score}
                            </Badge>
                        )}
                        <Badge
                            colorScheme={is_valid ? 'green' : 'red'}
                            fontSize="md"
                            px={3}
                            py={1}
                        >
                            {is_valid ? (
                                <HStack gap={1}>
                                    <FiCheckCircle />
                                    <Text>유효함</Text>
                                </HStack>
                            ) : (
                                <HStack gap={1}>
                                    <FiAlertCircle />
                                    <Text>제약 위반</Text>
                                </HStack>
                            )}
                        </Badge>
                    </HStack>
                </HStack>
            </Box>

            {/* Hard Constraints (필수 제약) */}
            {hard_constraints.length > 0 && (
                <Alert.Root status="error">
                    <FiAlertCircle />
                    <Box flex="1">
                        <Alert.Title>필수 제약 조건 위반 ({hard_constraints.length}개)</Alert.Title>
                        <Alert.Description>
                            <VStack align="stretch" gap={2} mt={2}>
                                {hard_constraints.map((constraint, idx) => (
                                    <Box
                                        key={idx}
                                        p={3}
                                        bg="red.50"
                                        borderRadius="md"
                                        borderLeft="3px solid"
                                        borderColor="red.500"
                                    >
                                        <HStack justify="space-between" mb={1}>
                                            <Text fontWeight="bold" fontSize="sm">
                                                {constraint.constraint_type}
                                            </Text>
                                            <Badge colorScheme="red" variant="subtle">
                                                {constraint.severity}
                                            </Badge>
                                        </HStack>
                                        <Text fontSize="sm" color="gray.700">
                                            {constraint.description}
                                        </Text>
                                        {constraint.affected_items &&
                                            constraint.affected_items.length > 0 && (
                                                <Text fontSize="xs" color="gray.600" mt={1}>
                                                    영향 받는 항목:{' '}
                                                    {constraint.affected_items.join(', ')}
                                                </Text>
                                            )}
                                    </Box>
                                ))}
                            </VStack>
                        </Alert.Description>
                    </Box>
                </Alert.Root>
            )}

            {/* Soft Constraints (권장 제약) */}
            {soft_constraints.length > 0 && (
                <Alert.Root status="warning">
                    <FiInfo />
                    <Box flex="1">
                        <Alert.Title>권장 제약 조건 위반 ({soft_constraints.length}개)</Alert.Title>
                        <Alert.Description>
                            <VStack align="stretch" gap={2} mt={2}>
                                {soft_constraints.map((constraint, idx) => (
                                    <Box
                                        key={idx}
                                        p={3}
                                        bg="yellow.50"
                                        borderRadius="md"
                                        borderLeft="3px solid"
                                        borderColor="yellow.500"
                                    >
                                        <HStack justify="space-between" mb={1}>
                                            <Text fontWeight="bold" fontSize="sm">
                                                {constraint.constraint_type}
                                            </Text>
                                            <Badge colorScheme="yellow" variant="subtle">
                                                {constraint.severity}
                                            </Badge>
                                        </HStack>
                                        <Text fontSize="sm" color="gray.700">
                                            {constraint.description}
                                        </Text>
                                        {constraint.affected_items &&
                                            constraint.affected_items.length > 0 && (
                                                <Text fontSize="xs" color="gray.600" mt={1}>
                                                    영향 받는 항목:{' '}
                                                    {constraint.affected_items.join(', ')}
                                                </Text>
                                            )}
                                    </Box>
                                ))}
                            </VStack>
                        </Alert.Description>
                    </Box>
                </Alert.Root>
            )}

            {/* 모든 제약 통과 */}
            {is_valid && hard_constraints.length === 0 && soft_constraints.length === 0 && (
                <Alert.Root status="success">
                    <FiCheckCircle />
                    <Box>
                        <Alert.Title>모든 제약 조건을 만족합니다</Alert.Title>
                        <Alert.Description>
                            스케줄이 유효하며 모든 필수 및 권장 제약 조건을 통과했습니다.
                        </Alert.Description>
                    </Box>
                </Alert.Root>
            )}
        </VStack>
    )
}
