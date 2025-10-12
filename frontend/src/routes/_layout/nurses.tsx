import {
  Alert,
  Badge,
  Box,
  Button,
  Container,
  Flex,
  Heading,
  HStack,
  IconButton,
  Input,
  Spinner,
  Switch,
  Table,
  Text,
  VStack,
} from "@chakra-ui/react"
import { createFileRoute } from "@tanstack/react-router"
import { useRef, useState } from "react"
import {
  FiAlertCircle,
  FiEdit2,
  FiPlus,
  FiTrash2,
  FiUpload,
} from "react-icons/fi"
import type { NursePublic, RoleType } from "@/client"
import { NurseFormModal } from "@/components/Nurses/NurseFormModal"
import { Field } from "@/components/ui/field"
import { useDeleteNurse, useImportNurses, useNurses } from "@/hooks/useNurses"

// 역할 한국어 매핑
const roleLabels: Record<RoleType, string> = {
  charge: "수간호사",
  acting: "주임간호사",
  training_charge: "교육전담간호사",
}

// 역할 색상 매핑
const roleColors: Record<RoleType, string> = {
  charge: "purple",
  acting: "blue",
  training_charge: "green",
}

export const Route = createFileRoute("/_layout/nurses")({
  component: NursesPage,
})

function NursesPage() {
  // 필터 상태
  const [filters, setFilters] = useState({
    search: "",
    team: "",
    role: "" as RoleType | "",
    night_possible: "",
    is_active: true,
    skip: 0,
    limit: 100,
  })

  // 모달 및 선택된 간호사 상태
  const [selectedNurse, setSelectedNurse] = useState<NursePublic | undefined>()
  const [isOpen, setIsOpen] = useState(false)

  // 파일 입력 ref
  const fileInputRef = useRef<HTMLInputElement>(null)

  // API 호출
  const {
    data: nursesData,
    isLoading,
    error,
  } = useNurses({
    ...filters,
    role: filters.role || undefined,
    night_possible:
      filters.night_possible === ""
        ? undefined
        : filters.night_possible === "true",
  })
  const deleteNurseMutation = useDeleteNurse()
  const importNursesMutation = useImportNurses()

  // 검색 핸들러
  const handleSearchChange = (value: string) => {
    setFilters((prev) => ({ ...prev, search: value, skip: 0 }))
  }

  // 필터 변경 핸들러
  const handleFilterChange = (key: string, value: any) => {
    setFilters((prev) => ({ ...prev, [key]: value, skip: 0 }))
  }

  // 모달 핸들러
  const handleCreateNurse = () => {
    setSelectedNurse(undefined)
    setIsOpen(true)
  }

  const handleEditNurse = (nurse: NursePublic) => {
    setSelectedNurse(nurse)
    setIsOpen(true)
  }

  const handleCloseModal = () => {
    setSelectedNurse(undefined)
    setIsOpen(false)
  }

  // 삭제 핸들러
  const handleDelete = async (nurseId: string, nurseName: string) => {
    if (window.confirm(`'${nurseName}' 간호사를 정말 삭제하시겠습니까?`)) {
      try {
        await deleteNurseMutation.mutateAsync({ nurseId })
      } catch (error) {
        console.error("Delete failed:", error)
      }
    }
  }

  // CSV 파일 임포트 핸들러
  const handleImportCSV = () => {
    fileInputRef.current?.click()
  }

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0]
    if (!file) return

    // 파일 형식 검증
    if (!file.name.toLowerCase().endsWith(".csv")) {
      alert("CSV 파일만 업로드할 수 있습니다.")
      if (fileInputRef.current) {
        fileInputRef.current.value = ""
      }
      return
    }

    // 파일 크기 검증 (10MB 제한)
    const maxSize = 10 * 1024 * 1024 // 10MB
    if (file.size > maxSize) {
      alert("파일 크기는 10MB를 초과할 수 없습니다.")
      if (fileInputRef.current) {
        fileInputRef.current.value = ""
      }
      return
    }

    try {
      const result = await importNursesMutation.mutateAsync(file)
      // 성공 메시지 표시 (선택사항)
      if (result.count > 0) {
        alert(`${result.count}명의 간호사가 성공적으로 등록되었습니다.`)
      }
    } catch (error) {
      console.error("CSV import failed:", error)
      // 에러는 이미 useImportNurses 훅에서 handleError로 처리됨
    } finally {
      // 파일 입력 초기화 (같은 파일 재선택 가능하도록)
      if (fileInputRef.current) {
        fileInputRef.current.value = ""
      }
    }
  }

  // 필터링된 간호사 목록
  const filteredNurses =
    nursesData?.data?.filter((nurse) => {
      if (
        filters.search &&
        !nurse.name.toLowerCase().includes(filters.search.toLowerCase())
      ) {
        return false
      }
      return true
    }) || []

  if (error) {
    return (
      <Container maxW="7xl" py={8}>
        <Alert.Root status="error">
          <FiAlertCircle />
          <Alert.Description>
            간호사 목록을 불러오는 중 오류가 발생했습니다.
          </Alert.Description>
        </Alert.Root>
      </Container>
    )
  }

  return (
    <Container maxW="7xl" py={8}>
      <VStack gap={6} align="stretch">
        {/* 헤더 */}
        <Flex justifyContent="space-between" alignItems="center">
          <Heading size="lg">간호사 관리</Heading>
          <HStack gap={2}>
            <Button
              variant="outline"
              onClick={handleImportCSV}
              loading={importNursesMutation.isPending}
              loadingText="업로드 중..."
            >
              <FiUpload />
              CSV 가져오기
            </Button>
            <Button colorScheme="blue" onClick={handleCreateNurse}>
              <FiPlus />
              간호사 등록
            </Button>
          </HStack>
        </Flex>

        {/* 숨겨진 파일 입력 */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv"
          onChange={handleFileChange}
          style={{ display: "none" }}
        />

        {/* CSV 업로드 에러 메시지 */}
        {importNursesMutation.error && (
          <Alert.Root status="error">
            <FiAlertCircle />
            <Alert.Description>
              CSV 파일 업로드 중 오류가 발생했습니다:{" "}
              {importNursesMutation.error.message}
            </Alert.Description>
          </Alert.Root>
        )}

        {/* 필터 */}
        <Box bg="gray.50" p={4} borderRadius="md">
          <VStack gap={4}>
            <HStack gap={4} w="full">
              <Field label="검색">
                <Input
                  placeholder="간호사 이름 검색..."
                  value={filters.search}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  bg="white"
                />
              </Field>
              <Field label="팀">
                <Input
                  placeholder="팀 필터링..."
                  value={filters.team}
                  onChange={(e) => handleFilterChange("team", e.target.value)}
                  bg="white"
                />
              </Field>
              <Field label="역할">
                <select
                  value={filters.role}
                  onChange={(e) =>
                    handleFilterChange("role", e.target.value as RoleType)
                  }
                  style={{
                    background: "white",
                    padding: "8px",
                    borderRadius: "4px",
                    border: "1px solid #ccc",
                    width: "100%",
                  }}
                >
                  <option value="">전체</option>
                  <option value="charge">수간호사</option>
                  <option value="acting">주임간호사</option>
                  <option value="training_charge">교육전담간호사</option>
                </select>
              </Field>
            </HStack>
            <HStack gap={4} w="full">
              <Field label="야간근무 가능">
                <select
                  value={filters.night_possible}
                  onChange={(e) =>
                    handleFilterChange(
                      "night_possible",
                      e.target.value === "true"
                        ? true
                        : e.target.value === "false"
                          ? false
                          : "",
                    )
                  }
                  style={{
                    background: "white",
                    padding: "8px",
                    borderRadius: "4px",
                    border: "1px solid #ccc",
                    width: "100%",
                  }}
                >
                  <option value="">전체</option>
                  <option value="true">가능</option>
                  <option value="false">불가능</option>
                </select>
              </Field>
              <Field label="활성 상태">
                <Switch.Root
                  checked={filters.is_active}
                  onCheckedChange={(checked) =>
                    handleFilterChange("is_active", checked)
                  }
                >
                  <Switch.HiddenInput />
                  <Switch.Control />
                </Switch.Root>
              </Field>
            </HStack>
          </VStack>
        </Box>

        {/* 테이블 */}
        <Box bg="white" borderRadius="md" overflow="hidden" boxShadow="sm">
          {isLoading ? (
            <Flex justify="center" p={8}>
              <Spinner size="lg" />
            </Flex>
          ) : (
            <Table.Root>
              <Table.Header bg="gray.50">
                <Table.Row>
                  <Table.ColumnHeader>이름</Table.ColumnHeader>
                  <Table.ColumnHeader>경력 (년)</Table.ColumnHeader>
                  <Table.ColumnHeader>팀</Table.ColumnHeader>
                  <Table.ColumnHeader>역할</Table.ColumnHeader>
                  <Table.ColumnHeader>야간근무</Table.ColumnHeader>
                  <Table.ColumnHeader>상태</Table.ColumnHeader>
                  <Table.ColumnHeader w="100px">액션</Table.ColumnHeader>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {filteredNurses.length === 0 ? (
                  <Table.Row>
                    <Table.Cell colSpan={7}>
                      <Text textAlign="center" color="gray.500" py={8}>
                        조건에 맞는 간호사가 없습니다.
                      </Text>
                    </Table.Cell>
                  </Table.Row>
                ) : (
                  filteredNurses.map((nurse) => (
                    <Table.Row key={nurse.id}>
                      <Table.Cell fontWeight="medium">{nurse.name}</Table.Cell>
                      <Table.Cell>
                        {nurse.experience}년
                        {nurse.experience >= 5 && (
                          <Badge ml={2} colorScheme="orange" size="sm">
                            시니어
                          </Badge>
                        )}
                      </Table.Cell>
                      <Table.Cell>{nurse.team}</Table.Cell>
                      <Table.Cell>
                        <Badge colorScheme={roleColors[nurse.role]}>
                          {roleLabels[nurse.role]}
                        </Badge>
                      </Table.Cell>
                      <Table.Cell>
                        <Badge
                          colorScheme={nurse.night_possible ? "green" : "red"}
                        >
                          {nurse.night_possible ? "가능" : "불가"}
                        </Badge>
                      </Table.Cell>
                      <Table.Cell>
                        <Badge colorScheme={nurse.is_active ? "green" : "gray"}>
                          {nurse.is_active ? "활성" : "비활성"}
                        </Badge>
                      </Table.Cell>
                      <Table.Cell>
                        <HStack gap={1}>
                          <IconButton
                            variant="ghost"
                            size="sm"
                            onClick={() => handleEditNurse(nurse)}
                          >
                            <FiEdit2 />
                          </IconButton>
                          <IconButton
                            variant="ghost"
                            size="sm"
                            color="red.500"
                            onClick={() => handleDelete(nurse.id, nurse.name)}
                            disabled={deleteNurseMutation.isPending}
                          >
                            <FiTrash2 />
                          </IconButton>
                        </HStack>
                      </Table.Cell>
                    </Table.Row>
                  ))
                )}
              </Table.Body>
            </Table.Root>
          )}
        </Box>

        {/* 통계 */}
        {nursesData && (
          <Box bg="white" p={4} borderRadius="md" boxShadow="sm">
            <Text fontWeight="medium" mb={2}>
              통계
            </Text>
            <HStack gap={6}>
              <Text>전체: {nursesData.count}명</Text>
              <Text>
                야간 가능:{" "}
                {filteredNurses.filter((n) => n.night_possible).length}명
              </Text>
              <Text>
                시니어 (5년+):{" "}
                {filteredNurses.filter((n) => n.experience >= 5).length}명
              </Text>
            </HStack>
          </Box>
        )}
      </VStack>

      {/* 간호사 등록/수정 모달 */}
      <NurseFormModal
        isOpen={isOpen}
        onClose={handleCloseModal}
        nurse={selectedNurse}
      />
    </Container>
  )
}
