"""Request and response shapes. They follow docs/02_api_contract.md, section B."""
from pydantic import BaseModel, Field


class RouteRequest(BaseModel):
    complaint_id: int | None = None
    text: str = Field(min_length=3, description="The complaint text")
    language: str = "English"
    department: str | None = None
    submitter_org_id: int | None = None
    location: str | None = None
    about_role: str | None = None


class RouteResponse(BaseModel):
    category_code: str
    handler_org_id: int | None
    handler_role: str | None
    about_org_id: int | None = None
    priority: str
    duplicate_of: int | None = None
    duplicate_group_id: int | None = None
    needs_clarification: bool = False
    clarification_question: str | None = None
    reasoning: str
