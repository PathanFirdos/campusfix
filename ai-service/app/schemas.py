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
    # Department of the person complained about (CSE, IT, ENTC). Empty = the reporter's own department.
    about_department: str | None = Field(default=None, max_length=100)
    skip_levels: int = Field(default=0, ge=0, le=3)
    # Until the classifier is built, the caller can name the category.
    # Later this is only a hint (for example when the user picks it on the form).
    category_code: str | None = None


class RouteResponse(BaseModel):
    category_code: str
    handler_org_id: int | None
    handler_role: str | None
    about_org_id: int | None = None
    priority: str
    duplicate_of: int | None = None
    duplicate_group_id: int | None = None
    affected_count: int | None = None
    needs_clarification: bool = False
    clarification_question: str | None = None
    reasoning: str
    trace: list[str] = []  # the steps the agent took, in order
